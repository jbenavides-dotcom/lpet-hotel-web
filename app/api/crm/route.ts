// Recibe los formularios del sitio (contacto + newsletter) y los registra en
// Bitrix24. Corre en el servidor de Vercel a propósito: la URL del webhook de
// Bitrix es la llave completa del CRM (scope `crm` entero), y llamándola desde
// el navegador quedaría escrita en el bundle público — cualquiera podría leer
// o borrar los ~6.900 contactos y ~6.100 deals. Por eso el secreto vive en una
// variable de entorno y nunca sale del servidor.
//
//   contacto   → Contacto + Deal en el embudo Prospectos (7), etapa "Validación"
//   newsletter → solo Contacto (un suscriptor no es una oportunidad comercial)
//
// ⚠️ Este archivo no sobrevive al build estático (`STATIC_EXPORT=true`, el de
// GitHub Pages): `output: "export"` no admite handlers POST. El dominio oficial
// corre en Vercel con SSR, que sí los soporta.

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WEBHOOK = process.env.BITRIX_WEBHOOK_URL;

// Sin n8n: el aviso vive dentro de Bitrix. Antes el correo a reservations@ lo
// mandaba un workflow alojado en la cuenta personal de n8n — una dependencia
// externa para algo que el CRM ya sabe hacer. Ahora cada mensaje de contacto
// abre una actividad pendiente para su responsable, que Bitrix le notifica por
// sus propios canales (campana, app móvil, correo según su configuración).

// Diego Velez (1) y Gerwin Gacia (11739): los dos que ya concentran los
// contactos y deals del CRM. Se reparten uno y uno.
const RESPONSABLES = [1, 11739];

const EMBUDO_PROSPECTOS = 7;
// Las etapas de este embudo están renombradas: la primera columna es
// PREPAYMENT_INVOICE ("Validación"), NO la que se llama NEW — que aquí es
// "Casos Especiales" y significa otra cosa.
const ETAPA_INICIAL = "C7:PREPAYMENT_INVOICE";
const TIPO_PROSPECTO = "UC_8743PS"; // TYPE_ID "Prospecto"
const ORIGEN_WEB = "WEB"; // SOURCE_ID "Sitio Web"

/**
 * Reparto entre responsables derivado del email, sin estado: en serverless no
 * hay dónde guardar el turno. Reparte parejo y, de yapa, un mismo remitente
 * siempre cae en la misma persona, que así conserva el hilo.
 */
function elegirResponsable(email: string): number {
  let h = 0;
  for (let i = 0; i < email.length; i++) h = (h * 31 + email.charCodeAt(i)) >>> 0;
  return RESPONSABLES[h % RESPONSABLES.length];
}

const limpiar = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/**
 * Bitrix guarda COMMENTS como HTML: en texto plano los saltos de línea se
 * pierden y el mensaje se lee como un párrafo corrido. Se escapa lo que llega
 * (nadie inyecta marcado en el CRM) y solo los saltos se vuelven <br>.
 */
const aHtml = (texto: string) =>
  texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r?\n/g, "<br>");

async function bitrix<T>(metodo: string, cuerpo: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${WEBHOOK}${metodo}.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const data = await res.json();
  // Bitrix devuelve los errores como {"error": "", "error_description": "..."} —
  // con `error` en cadena VACÍA. Un `if (data.error)` los da por buenos y el
  // fallo pasa como éxito, así que hay que mirar ambos campos.
  if (data.error !== undefined || data.error_description) {
    throw new Error(
      `${metodo}: ${data.error_description || data.error || "error sin descripción"}`,
    );
  }
  return data.result as T;
}

/** Devuelve el ID del contacto que ya tenga ese correo, o null si no existe. */
async function buscarContacto(email: string): Promise<number | null> {
  const r = await bitrix<{ CONTACT?: number[] }>("crm.duplicate.findbycomm", {
    type: "EMAIL",
    values: [email],
    entity_type: "CONTACT",
  });
  return r?.CONTACT?.[0] ?? null;
}

/**
 * Reutiliza el contacto si el correo ya está en la base — con ~6.900 contactos
 * cargados, crear uno nuevo por cada mensaje ensuciaría el CRM. Nunca modifica
 * el existente: solo lo devuelve para engancharle el deal.
 */
async function obtenerOCrearContacto(datos: {
  nombre: string;
  apellido: string;
  email: string;
  telefono?: string;
  comentario: string;
  responsable: number;
}): Promise<{ id: number; creado: boolean }> {
  const existente = await buscarContacto(datos.email);
  if (existente) return { id: existente, creado: false };

  const id = await bitrix<number>("crm.contact.add", {
    fields: {
      NAME: datos.nombre,
      LAST_NAME: datos.apellido,
      EMAIL: [{ VALUE: datos.email, VALUE_TYPE: "WORK" }],
      // MOBILE y no WORK: el número se pide como "Teléfono / WhatsApp", así que
      // el equipo va a escribirle por ahí.
      ...(datos.telefono
        ? { PHONE: [{ VALUE: datos.telefono, VALUE_TYPE: "MOBILE" }] }
        : {}),
      TYPE_ID: TIPO_PROSPECTO,
      SOURCE_ID: ORIGEN_WEB,
      SOURCE_DESCRIPTION: datos.comentario,
      ASSIGNED_BY_ID: datos.responsable,
      OPENED: "Y",
    },
    params: { REGISTER_SONET_EVENT: "Y" },
  });
  return { id, creado: true };
}

/**
 * Abre una actividad pendiente sobre el deal para que le aparezca al
 * responsable en su lista de tareas del CRM. Reemplaza el correo que antes
 * mandaba n8n. Nunca lanza: si falla, el deal ya quedó creado y el mensaje no
 * se pierde — solo se queda sin recordatorio.
 */
async function abrirPendiente(datos: {
  dealId: number;
  contactId: number;
  email: string;
  responsable: number;
  titulo: string;
  cuerpo: string;
}): Promise<boolean> {
  try {
    await bitrix<number>("crm.activity.add", {
      fields: {
        OWNER_TYPE_ID: 2, // 2 = deal
        OWNER_ID: datos.dealId,
        TYPE_ID: 4, // 4 = otro
        SUBJECT: `Responder: ${datos.titulo}`,
        DESCRIPTION: datos.cuerpo,
        DESCRIPTION_TYPE: 3, // 3 = HTML
        RESPONSIBLE_ID: datos.responsable,
        COMPLETED: "N",
        PRIORITY: 2, // media
        DIRECTION: 1, // entrante
        // COMMUNICATIONS es obligatorio y no basta con el ENTITY: sin VALUE y
        // TYPE, Bitrix rechaza la actividad con "not defined or invalid".
        COMMUNICATIONS: [
          {
            VALUE: datos.email,
            TYPE: "EMAIL",
            ENTITY_ID: datos.contactId,
            ENTITY_TYPE_ID: 3, // 3 = contacto
          },
        ],
      },
    });
    return true;
  } catch (e) {
    console.error("[crm] no se pudo abrir la actividad", e);
    return false;
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "json" }, { status: 400 });
  }

  const tipo = limpiar(body.type, 40).toLowerCase() || "contacto";
  const email = limpiar(body.email, 150).toLowerCase();
  if (!emailValido(email)) {
    return NextResponse.json({ ok: false, error: "email" }, { status: 400 });
  }

  const responsable = elegirResponsable(email);

  // Bitrix es ahora el único destino: sin credencial no hay dónde guardar el
  // mensaje, así que se devuelve error en vez de responderle "gracias" a quien
  // escribió y perder lo que mandó.
  if (!WEBHOOK) {
    console.error("[crm] falta BITRIX_WEBHOOK_URL — no se registró en el CRM");
    return NextResponse.json({ ok: false, error: "config" }, { status: 500 });
  }

  try {
    if (tipo === "newsletter") {
      // Sin deal: es una suscripción, no una oportunidad. Queda en la base con
      // el origen marcado para poder segmentarla después en campañas.
      const nombre = limpiar(body.name ?? body.nombre, 100);
      const { id, creado } = await obtenerOCrearContacto({
        nombre: nombre || email.split("@")[0],
        apellido: "",
        email,
        comentario: "Newsletter — lapalmayeltucanhotel.com",
        responsable,
      });
      return NextResponse.json({ ok: true, contactId: id, creado });
    }

    const nombre = limpiar(body.first_name, 100);
    const apellido = limpiar(body.last_name, 100);
    const telefono = limpiar(body.phone, 40);
    const asunto = limpiar(body.subject, 200);
    const mensaje = limpiar(body.message, 5000);

    const { id: contactId, creado } = await obtenerOCrearContacto({
      nombre: nombre || email.split("@")[0],
      apellido,
      email,
      telefono,
      comentario: "Formulario de contacto — lapalmayeltucanhotel.com",
      responsable,
    });

    // El teléfono se repite en el deal a propósito: si el contacto ya existía,
    // no se toca su ficha (solo tenemos permiso de creación), así que este
    // sería el único lugar donde el número queda registrado.
    const cuerpo = telefono ? `Tel: ${telefono}\n\n${mensaje}` : mensaje;
    const titulo = [nombre, apellido].filter(Boolean).join(" ") || email;
    const dealId = await bitrix<number>("crm.deal.add", {
      fields: {
        TITLE: asunto ? `${titulo} — ${asunto}` : `${titulo} — Contacto web`,
        CATEGORY_ID: EMBUDO_PROSPECTOS,
        STAGE_ID: ETAPA_INICIAL,
        CONTACT_ID: contactId,
        SOURCE_ID: ORIGEN_WEB,
        SOURCE_DESCRIPTION: "Formulario de contacto — lapalmayeltucanhotel.com",
        COMMENTS: aHtml(cuerpo),
        ASSIGNED_BY_ID: responsable,
        OPENED: "Y",
      },
      params: { REGISTER_SONET_EVENT: "Y" },
    });

    // El recordatorio va después del deal y no bloquea la respuesta: si esto
    // falla, el mensaje ya está guardado en el CRM.
    const pendiente = await abrirPendiente({
      dealId,
      contactId,
      email,
      responsable,
      titulo: asunto || "consulta desde la web",
      cuerpo: aHtml(cuerpo),
    });

    return NextResponse.json({ ok: true, contactId, dealId, creado, pendiente });
  } catch (e) {
    console.error("[crm]", e);
    return NextResponse.json({ ok: false, error: "crm" }, { status: 502 });
  }
}
