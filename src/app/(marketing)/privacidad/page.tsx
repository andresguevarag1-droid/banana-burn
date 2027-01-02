import { LegalPage, type LegalSection } from "../legal";
import { social } from "../seo";

// Pública e igual para todos: ISR (la CDN la sirve y se regenera cada hora; nada depende de la persona).
export const revalidate = 3600;

const DESCRIPTION = "Cómo Banana Burn trata tus datos personales y de salud: qué recopilamos, para qué, con quién los compartimos y cómo ejercer tus derechos.";
export const metadata = { title: "Política de privacidad", description: DESCRIPTION, ...social({ title: "Política de privacidad de Banana Burn", description: DESCRIPTION, path: "/privacidad" }) };

const S: LegalSection[] = [
  { id: "responsable", t: "Quién es responsable de tus datos", p: [
    // TODO(dueño): agregar la cédula jurídica de Atlas Resources SRL cuando esté confirmada (p. ej. "cédula jurídica 3-102-…").
    "Banana Burn es una marca de Atlas Solutions CR LLC (9251 SW 13th St, Miami, FL 33174, Estados Unidos), la empresa que cobra los planes. El responsable de la base de datos es Atlas Resources SRL, sociedad costarricense con domicilio en San José, Costa Rica, que opera la aplicación. Para cualquier asunto de privacidad escríbenos a hola@bananaburn.app.",
  ] },
  { id: "datos", t: "Qué datos recopilamos", p: [
    "Solo pedimos lo necesario para crear tu plan y acompañarte:",
    ["Cuenta: nombre, correo electrónico y, si entras con Google, tu foto de perfil.", "Perfil físico: fecha de nacimiento, sexo, estatura, peso, peso meta, nivel, días y equipo para entrenar.", "Progreso: pesajes, medidas corporales, fotos de progreso, entrenos, series, cargas y récords.", "Alimentación y hábitos: comidas registradas, agua, pasos, sueño, energía, náuseas y fibra.", "Salud del teléfono (opcional, solo en la app de iPhone o Android): pasos, energía activa y peso de Apple Salud o Health Connect.", "Programa Banana Shield (opcional): que usas un medicamento GLP-1, cuál y el día de aplicación.", "Comunidad: publicaciones, comentarios, reacciones, seguidores, reportes, tus insignias y tu nivel de perfil (calculado con tus programas, certificados, nivel y racha).", "Verificación de identidad (opcional): fotos de tu documento y una selfie, que borramos al decidir (ver más abajo).", "Pagos: plan, estado de la suscripción e identificadores del procesador de pagos. Nunca vemos ni guardamos los datos de tu tarjeta.", "Uso técnico: dispositivo, navegador y registros de error necesarios para que la app funcione y sea segura."],
  ] },
  { id: "sensibles", t: "Datos de salud (datos sensibles)", p: [
    "El peso, las medidas, las fotos, la alimentación y el uso de medicamentos son datos sensibles según la Ley N.º 8968. Los tratamos únicamente con tu consentimiento expreso, que das al crear tu plan, y solo para personalizar tu entrenamiento y nutrición.",
    "Las fotos de progreso son privadas: se guardan en un almacenamiento cerrado y solo tú puedes verlas mediante enlaces temporales. No aparecen en la comunidad ni las ve nuestro equipo salvo que tú nos lo pidas para soporte.",
  ] },
  { id: "identidad", t: "Verificación de identidad (opcional)", p: [
    "Si quieres el sello Verificado, nos envías una foto del frente de tu documento de identidad (cédula, DIMEX, pasaporte o el documento de tu país), una selfie sosteniéndolo y tu nombre como aparece en él. Es voluntario y lo haces con tu consentimiento expreso.",
    ["Para qué: solo para confirmar que eres una persona real y mostrar el sello Verificado en tu perfil y junto a tu nombre en la comunidad.", "Nunca te pedimos ni guardamos el número completo del documento: solo el tipo de documento, el país y sus últimos 3 caracteres.", "Las fotos van a un almacenamiento privado. Solo una persona de soporte las ve, con enlaces que vencen en 60 segundos, y cada apertura queda registrada.", "Al aprobar o rechazar, borramos las fotos y tu nombre del documento. Si no alcanzamos a revisarlo, se borran a los 30 días.", "Después guardamos solo el resultado, quién lo revisó, las fechas y, si se rechazó, el motivo.", "Puedes retirar tu verificación cuando quieras desde Mi perfil: borramos todo lo que quede y pierdes el sello."],
  ] },
  { id: "ubicacion", t: "Ubicación de tus carreras (opcional)", p: [
    "Si usas Correr, la app lee la ubicación GPS de tu teléfono solo mientras registras una carrera, con tu permiso. En el navegador mide solo con la pantalla encendida. En la app de iPhone o Android también mide con la pantalla apagada o mientras usas otra app, hasta que terminas la carrera: lo verás en el indicador de ubicación del iPhone o en un aviso fijo de Banana Burn en Android. Fuera de una carrera nunca leemos tu ubicación. Puedes negar o quitar el permiso en tu navegador o en los ajustes del teléfono cuando quieras; el resto de la app funciona igual.",
    ["Para qué: medir la distancia, el tiempo y el ritmo, mostrarte el mapa de tu carrera y, si tienes una temporada de running, ajustar tu semana y darle a la coach tus números recientes (sin lugares).", "Los puntos se guardan primero en tu teléfono por si se corta la conexión y se borran de ahí al guardar la carrera.", "El mapa guardado no incluye los primeros ni los últimos 200 m, para no mostrar dónde vives o trabajas.", "Tus carreras son privadas: no aparecen en la comunidad ni las ve nuestro equipo. Solo usamos totales anónimos (cantidad y km) para mejorar las temporadas.", "Las imágenes del mapa vienen de OpenStreetMap: tu navegador les pide las imágenes de la zona que ves, sin tus datos de cuenta.", "Puedes borrar cada carrera cuando quieras; también se borran al borrar tu cuenta."],
  ] },
  { id: "salud-conectada", t: "Apple Salud y Health Connect (opcional, solo en la app)", p: [
    "En la app de Banana Burn para iPhone y Android puedes conectar la app Salud de Apple (HealthKit) o Health Connect de Google. Es opcional y solo pasa si tocas Conectar y das el permiso del sistema.",
    ["Qué leemos: tus pasos, tu energía activa (calorías activas quemadas) y tu peso. Nada más. No escribimos ni borramos nada en Salud ni en Health Connect.", "Qué guardamos: los pasos y la energía activa de los últimos 7 días en tu registro diario, y los pesajes de los últimos 30 días que no hayas anotado a mano. Lo que anotas tú siempre manda.", "Para qué: llenar tu registro, contar tus pasos en tus retos y tu racha, y mostrar tu progreso. Tu peso también ajusta tu plan y lo que sabe el Coach Banana, igual que un pesaje que anotes a mano.", "No usamos estos datos para publicidad, no los vendemos y no los compartimos con anunciantes como Meta.", "Para dejar de sincronizar, entra a Perfil, Pasos y peso. Para quitar el permiso: en iPhone, Ajustes, Salud, Acceso a datos y dispositivos, Banana Burn; en Android, Health Connect, Permisos de apps, Banana Burn. Lo ya guardado se borra al borrar esos registros o tu cuenta."],
  ] },
  { id: "uso", t: "Para qué usamos tus datos", p: [
    ["Calcular tus calorías, proteína y rutina, y ajustarlas cada semana según tu progreso.", "Darte respuestas del Coach Banana con el contexto de tu plan.", "Enviarte recordatorios y resúmenes que tú elijas, y correos sobre tu cuenta y tus pagos.", "Mostrar tu actividad en la comunidad solo según la privacidad que configures.", "Prevenir abuso, fraude y accesos no autorizados.", "Mejorar la app con métricas agregadas que no te identifican."],
    "Medir y mejorar nuestros anuncios en Instagram y Facebook (ver Meta más abajo).",
    "No vendemos tus datos. Nunca compartimos con anunciantes tus datos de salud, tu peso, tus comidas ni tus fotos.",
  ] },
  { id: "terceros", t: "Con quién los compartimos", p: [
    "Trabajamos con proveedores que procesan datos por cuenta nuestra y bajo contrato:",
    ["Supabase: base de datos, autenticación y almacenamiento de fotos.", "Vercel: alojamiento de la aplicación.", "Anthropic, un proveedor externo de inteligencia artificial: genera las respuestas del Coach Banana y los comentarios al terminar un entreno. Le enviamos tus mensajes y un resumen de tu plan (nombre, país, sexo, estatura, peso, meta y entrenos y, si los registraste, tu tratamiento GLP-1 y tus molestias), sin tu correo ni tus datos de pago. También lee las fotos de comida que tú tomas en Nutrición para estimar sus calorías: se envía solo la foto, sin tu nombre ni tu correo, y nosotros no la guardamos. En la app de iPhone y Android te pedimos permiso antes del primer envío, y siempre puedes retirarlo en Perfil, Permisos de datos.", "Resend: envío de correos.", "Sentry: nos avisa cuando algo falla en la app o la web. Recibe el error, la pantalla donde pasó y datos técnicos del teléfono o navegador; antes de enviarlo quitamos tu nombre, tu correo y lo que escribiste.", "ONVO Pay y Tilopay: solo cobros y tarjetas guardadas antes del 16 de diciembre de 2026.", "Stripe: procesamiento de pagos en todos los países, con tarjeta, Apple Pay o Google Pay, a nombre de Atlas Solutions CR LLC. Recibe tu correo, tu nombre y los datos de tu tarjeta, que nunca pasan por nuestros servidores.", "RevenueCat: si compras tu plan en la app de iPhone o de Android, confirma con Apple o con Google Play el estado de tu suscripción. Recibe un identificador de tu cuenta y los datos de esa compra; no recibe tu correo, tu nombre ni tus datos de salud.", "Apple y Google: entregan los avisos de la app en tu teléfono (Apple Push Notification service y Firebase Cloud Messaging). Reciben un identificador del teléfono y el texto del aviso.", "Meta Platforms (Instagram y Facebook): con el Meta Pixel y su API de Conversiones medimos qué anuncios llevan a una visita, un registro o una suscripción. Meta recibe la página visitada, el tipo de evento (por ejemplo, registro o suscripción y su precio), tu dirección IP, tu navegador y sus propias cookies. No recibe tu correo, tu nombre ni ningún dato de salud."],
    "Si te uniste con el enlace de tu condominio, la administración del condominio no recibe tus datos personales: solo sabe cuántos residentes se unieron y cuántos entrenaron en la semana, en total. Nunca ve tu nombre, tu correo, tu peso, tus entrenos ni tu comida.",
    "Algunos de estos proveedores almacenan datos fuera de tu país y de Costa Rica (principalmente en Estados Unidos). Al aceptar esta política autorizas esa transferencia, que hacemos con medidas de seguridad equivalentes a las exigidas por la ley costarricense.",
  ] },
  { id: "derechos", t: "Tus derechos", p: [
    "Puedes ejercer en cualquier momento tus derechos de acceso, rectificación, cancelación (eliminación) y oposición, y retirar tu consentimiento:",
    ["Descargar todos tus datos desde Perfil (Descargar mis datos).", "Corregir tus datos desde Perfil.", "Borrar tu cuenta desde Perfil (Borrar mi cuenta): eliminamos tus datos y fotos de forma definitiva.", "Escribir a hola@bananaburn.app; respondemos en un máximo de 5 días hábiles."],
    "Si consideras que no atendimos tu solicitud, puedes acudir a la Agencia de Protección de Datos de los Habitantes (PRODHAB).",
  ] },
  { id: "estados-unidos", t: "Si vives en Estados Unidos", p: [
    "Tienes los mismos derechos de esta política: ver, descargar, corregir y borrar tus datos, desde Perfil o escribiendo a hola@bananaburn.app. No vendemos tus datos personales ni los cambiamos por dinero.",
    "Los correos de novedades y recordatorios llevan siempre un enlace para dejar de recibirlos, que atendemos en un máximo de 10 días hábiles, y la dirección postal de la empresa. Los correos de tu cuenta y de tus cobros te siguen llegando mientras tengas cuenta.",
    "También puedes escribirnos por correo postal a Atlas Solutions CR LLC, 9251 SW 13th St, Miami, FL 33174, Estados Unidos.",
  ] },
  { id: "conservacion", t: "Cuánto tiempo los guardamos", p: [
    "Guardamos tus datos mientras tu cuenta esté activa. Si la borras, los eliminamos en un plazo máximo de 30 días, salvo los registros de pagos que debamos conservar por obligaciones contables o tributarias.",
  ] },
  { id: "seguridad", t: "Cómo los protegemos", p: [
    "Usamos conexiones cifradas, control de acceso por usuario en la base de datos, fotos privadas con enlaces temporales y acceso restringido del equipo según su función. Ningún sistema es infalible: si ocurre un incidente que afecte tus datos, te avisaremos y lo comunicaremos a la PRODHAB según la ley.",
  ] },
  { id: "menores", t: "Menores de edad", p: [
    "Banana Burn es solo para personas mayores de 18 años. Si detectamos una cuenta de una persona menor de edad, la eliminamos.",
  ] },
  { id: "cookies", t: "Cookies y almacenamiento local", p: [
    "Usamos cookies y almacenamiento local necesarios para mantener tu sesión, recordar preferencias de la app y proteger la cuenta.",
    "Para saber dónde se traba la app guardamos un identificador al azar en tu navegador y, con él, las pantallas que abres, cuánto tiempo pasas en ellas y los botones que tocas. Si creas una cuenta, ese recorrido queda asociado a ella. No guardamos lo que escribes ni tus respuestas sobre tu cuerpo o tu salud en ese registro, y no lo compartimos con Meta.",
    "Además, el Meta Pixel guarda cookies de Meta (_fbp y _fbc) para medir los anuncios. Puedes bloquearlas desde la configuración de tu navegador o con un bloqueador de anuncios, y administrar tus preferencias de anuncios en tu cuenta de Meta; la app funciona igual.",
  ] },
  { id: "cambios", t: "Cambios a esta política", p: [
    "Si hacemos cambios importantes te avisaremos en la app o por correo antes de que entren en vigor.",
  ] },
];

export default function Page() {
  return <LegalPage title="Política de privacidad" updated="1 de enero de 2027" intro="Tus datos de salud son tuyos. Esta política explica qué datos usamos, para qué, con quién los compartimos y cómo ejercer tus derechos. Como la empresa está en Costa Rica, se rige por la Ley N.º 8968 de Protección de la Persona frente al Tratamiento de sus Datos Personales y su reglamento, sin perjuicio de los derechos que te dé la ley de tu país." sections={S} />;
}
