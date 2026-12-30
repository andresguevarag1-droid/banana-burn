// en-US: email (#287). Correos de la prueba (#301): secuencia de los días 2, 4 y 6, recuperación de los días 8 y 10,
// segundo entreno, meta semanal y activación A0 a A2, más el pie de todos los correos. El copy completo está en
// docs/emails/en.md. Las frases con precios se arman igual que en src/lib/email/templates.ts (PLANS y ANNUAL_SEASON_NOTE):
// si cambia un precio, la clave cambia con él; email-en.test.ts avisa si una frase queda sin traducir.
import { MODE_LINE_EN, MODE_LINE_ES, PLANS, annualSaving } from "@/lib/plans";
import { usd2 } from "@/lib/num";

const [ENTRENO, COMPLETO] = PLANS;
const seasonEs = MODE_LINE_ES;
const SEASON = MODE_LINE_EN;
const TRAINING = "Training", FULL = "Training + Nutrition";

export const EMAIL: Record<string, string> = {
  // Pie de todos los correos
  "Abrir la app": "Open the app",
  "Mi progreso": "My progress",
  "Ayuda": "Help",
  "Dejar de recibir estos correos": "Stop getting these emails",
  "Ajustar avisos": "Notification settings",
  "Banana Burn, tu entrenador personal en el celular.": "Banana Burn, your personal trainer on your phone.",
  "Banana Burn, tu entrenador personal en el celular": "Banana Burn, your personal trainer on your phone",
  "Ayuda: {email}": "Help: {email}",
  "Dejar de recibir estos correos: {url}": "Stop getting these emails: {url}",

  // Secuencia de la prueba: días 2, 4 y 6
  "Tu prueba de 7 días": "Your 7-day trial",
  "Recibes este correo porque estás en tu prueba de 7 días y tienes activados los recordatorios de Banana Burn.":
    "You're getting this email because you're on your 7-day trial and have Banana Burn reminders turned on.",
  "Tu primer entreno dura 12 minutos": "Your first workout takes 12 minutes",
  "Hazlo hoy en casa y ya sabes cómo se siente.": "Do it at home today and see how it feels.",
  "Hacer mi primer entreno": "Do my first workout",
  "Te quedan días gratis y todavía no probaste lo principal. Tu primer entreno dura 12 minutos, es en casa y sin equipo.": "You still have free days and haven't tried the main part yet. Your first workout takes 12 minutes, at home, no equipment.",
  "Abres, sigues cada ejercicio con su animación y listo. No tienes que preparar nada.": "Open it, follow each animated exercise, and you're done. Nothing to prepare.",
  "Ya entrenaste. Ahora tómale una foto a tu comida": "You trained. Now take a photo of your food",
  "Ves sus calorías sin buscar alimento por alimento.": "See its calories without searching food by food.",
  "Tomar la foto de mi comida": "Take a photo of my food",
  "Te falta la otra mitad: tu comida. En tu próximo plato, tómale una foto y te preguntamos por lo que no se ve, como el aceite.": "The other half is your food. Take a photo of your next plate and we'll ask about what the photo can't show, like the oil.",
  "Recibes la tabla con calorías, proteína, carbos y grasa. Es un cálculo aproximado y puedes corregirlo antes de guardar.": "You get a table with calories, protein, carbs and fat. It's an estimate and you can correct it before saving.",
  "Tu siguiente entreno ya está listo": "Your next workout is ready",
  "Con el peso que te toca, según lo que hiciste.": "With the right weight, based on what you did.",
  "Ver mi siguiente entreno": "See my next workout",
  "Ya entrenaste y ya registraste tu comida. Eso es usar Banana Burn completa.": "You've trained and logged your food. That's using all of Banana Burn.",
  "Tu siguiente entreno parte de lo que levantaste la última vez. Revisa qué día te toca y respeta tu descanso.": "Your next workout builds on what you lifted last time. Check which day it's on and take your rest.",
  "¿12 minutos hoy?": "12 minutes today?",
  "Todavía estás a tiempo de probarla gratis.": "You can still try it for free.",
  "Empezar ahora": "Start now",
  "Aún no hiciste tu primer entreno, y así es difícil saber si Banana Burn es para ti. Son 12 minutos, en casa y sin equipo.": "You haven't done your first workout yet, so it's hard to know if Banana Burn is for you. It's 12 minutes, at home, no equipment.",
  "Si algo te frenó, responde este correo y cuéntame qué fue. Y si prefieres no seguir, cancelas en Mi plan antes del primer cobro y no pagas nada.": "If something stopped you, reply to this email and tell me what it was. If you'd rather not continue, cancel in My plan before the first charge and you pay nothing.",
  "¿Qué comes hoy? Tómale una foto": "What are you eating today? Take a photo",
  "Pruébala mientras la tienes gratis.": "Try it while it's free.",
  "En tus días gratis tienes la foto de tu comida, y todavía no la usaste. Pruébala con tu próximo plato, aunque sea comida rápida.": "Your free days include the food photo and you haven't used it yet. Try it on your next plate, even if it's fast food.",
  "Con una sola foto sabes si te sirve. Después de la prueba viene solo en Entreno + Nutrición.": "One photo is enough to know if it helps. After the trial it only comes with Training + Nutrition.",
  "Mira lo que ya llevas": "See what you've done so far",
  "Tus entrenos y tus comidas, en el mismo lugar.": "Your workouts and your meals, in the same place.",
  "Tus entrenos y tus comidas ya están juntos, sin otra app. En Progreso ves cómo cambia tu fuerza.": "Your workouts and meals are already together, with no other app. In Progress you can see how your strength changes.",
  "Para tener con qué comparar, haz un entreno más esta semana.": "To have something to compare, do one more workout this week.",
  "Tus 7 días gratis": "Your 7 free days",
  "Tu primer resultado empieza por registrar": "Your first result starts with logging",
  "Mira lo que ya guardaste y abre el entreno de hoy.": "See what you've saved and open today's workout.",
  "Tu primer resultado puede ser una sesión registrada, no un cambio en la báscula. Si ya entrenaste, revisa en Progreso lo que guardaste: ese es tu punto de partida para comparar más adelante.":
    "Your first result can be a logged session, not a change on the scale. If you already trained, check what you saved in Progress: that's your starting point to compare against later.",
  "Si todavía no empezaste, hoy puedes dar ese primer paso. Abre tu rutina, sigue la técnica de cada ejercicio y registra el peso y las repeticiones que hagas.":
    "If you haven't started yet, today you can take that first step. Open your routine, follow the form for each exercise and log the weight and reps you do.",
  "Consulta lo que te toca hoy y respeta los días de descanso de tu plan. No necesitas demostrar nada en dos días: necesitas un comienzo que puedas repetir.":
    "Check what's on for today and keep the rest days in your plan. You don't need to prove anything in two days. You need a start you can repeat.",
  "Ver mi entreno": "See my workout",
  "Más que completar el entreno de hoy": "More than finishing today's workout",
  "Progreso, comida y carrera: elige qué quieres sostener.": "Progress, food and running: choose what you want to keep up.",
  "Seguir te permite comparar tu fuerza, peso, medidas y fotos en Progreso. No todo el avance se ve en la báscula.":
    "Keeping going lets you compare your strength, weight, measurements and photos in Progress. Not all progress shows up on the scale.",
  [`Con ${COMPLETO.name} también puedes registrar tus comidas y consultar tus calorías y macros. La nutrición está incluida durante tu prueba; después depende del plan que elijas.`]:
    `With ${FULL} you can also log your meals and check your calories and macros. Nutrition is included during your trial. After that, it depends on the plan you choose.`,
  [`¿También corres? Banana Run registra tus carreras con GPS. Para un plan de carrera guiado, explora el Modo Running. ${seasonEs}.`]:
    `Do you run too? Banana Run tracks your runs with GPS. For a guided running plan, check out Running Mode. ${SEASON}.`,
  "Revisa qué quieres mantener en tu rutina y qué plan lo incluye.": "Look at what you want to keep in your routine and which plan includes it.",
  "Ver qué incluye mi plan": "See what my plan includes",
  "Elige cómo quieres seguir": "Choose how you want to keep going",
  "Compara el ahorro anual y las opciones mensuales en Mi plan.": "Compare the yearly savings and the monthly options in My plan.",
  "Revisa qué opción se adapta a ti.": "See which option fits you.",
  [`Anual: ${ENTRENO.name} cuesta ${usd2(ENTRENO.price.anual)} al año; ahorras ${usd2(annualSaving(ENTRENO))} frente a 12 mensualidades. ${COMPLETO.name} cuesta ${usd2(COMPLETO.price.anual)} al año; ahorras ${usd2(annualSaving(COMPLETO))}. ${seasonEs}.`]:
    `Yearly: ${TRAINING} costs ${usd2(ENTRENO.price.anual)} a year, so you save ${usd2(annualSaving(ENTRENO))} compared with 12 monthly payments. ${FULL} costs ${usd2(COMPLETO.price.anual)} a year, so you save ${usd2(annualSaving(COMPLETO))}. ${SEASON}.`,
  [`Mensual: ${ENTRENO.name} cuesta ${usd2(ENTRENO.price.mes)} al mes y ${COMPLETO.name}, ${usd2(COMPLETO.price.mes)} al mes. Nutrición está incluida solo en ${COMPLETO.name}.`]:
    `Monthly: ${TRAINING} costs ${usd2(ENTRENO.price.mes)} a month and ${FULL} costs ${usd2(COMPLETO.price.mes)} a month. Nutrition is only included in ${FULL}.`,
  "Estos son precios regulares en USD, con IVA incluido. El ahorro anual compara 12 meses a precio regular, sin promociones.":
    "These are regular prices in USD, tax included. The yearly savings compare 12 months at the regular price, without promotions.",
  "En Mi plan puedes revisar tu elección y las condiciones que aplican a tu cuenta antes de confirmar cualquier cambio.":
    "In My plan you can review your choice and the terms for your account before you confirm any change.",
  "Revisar mi plan": "Review my plan",

  // Recuperación: días 8 y 10
  "Tu prueba terminó": "Your trial ended",
  "Recibes este correo porque tu prueba de 7 días terminó sin elegir un plan y tienes activados los recordatorios de Banana Burn.":
    "You're getting this email because your 7-day trial ended without a plan and you have Banana Burn reminders turned on.",
  "{n} entreno": "{n} workout",
  "{n} entrenos": "{n} workouts",
  "{n} serie": "{n} set",
  "{n} series": "{n} sets",
  "{n} día": "{n} day",
  "{n} días": "{n} days",
  "{total} levantados": "{total} lifted",
  ", con {items}": ", with {items}",
  " y ": " and ",
  // #332: campaña "primer mes al 50 %" a cuentas anteriores.
  "En Banana Burn ya hiciste {workouts}{extra}. Todo eso sigue guardado en tu cuenta.": "In Banana Burn you've already done {workouts}{extra}. All of it is still saved in your account.",
  "Tu primer entreno dura {min} min": "Your first workout takes {min} min",
  "Creaste tu cuenta en Banana Burn, pero todavía no hiciste tu primer entreno. Dura {min} min, lo puedes hacer en casa y la app te dice cada ejercicio, cuántas veces y cuándo descansar.":
    "You created your Banana Burn account but haven't done your first workout yet. It takes {min} min, you can do it at home, and the app tells you every exercise, how many reps and when to rest.",
  "¿Qué te faltó para empezar?": "What kept you from starting?",
  "Una pregunta corta. Leo todas las respuestas.": "One short question. I read every reply.",
  "Soy Andrés, de Banana Burn. Armaste tu plan de entreno, pero no llegaste a empezarlo, y quiero entender por qué.": "I'm Andrés, from Banana Burn. You built your workout plan but never got to start it, and I'd like to understand why.",
  "¿Fue el precio, la tarjeta, una duda o simplemente no era el momento? Respóndeme con una línea. Leo todas las respuestas.": "Was it the price, the card, a question, or just not the right time? Reply with one line. I read every reply.",
  "Si todavía quieres empezar, tu plan sigue guardado. El primer mes cuesta {first} (USD) y después {full} al mes. Si en los primeros {n} días ves que no es para ti, te devolvemos el 100 %.": "If you still want to start, your plan is saved. The first month costs {first} (USD), then {full} a month. If it's not for you within the first {n} days, we refund 100%.",
  "Recibes este correo porque armaste tu plan en Banana Burn y tienes activados los recordatorios.": "You're getting this email because you built your plan on Banana Burn and have reminders turned on.",
  "Tu primer mes cuesta {first} (USD) y después {full} al mes. Cancelas cuando quieras desde Mi plan.": "Your first month costs {first} (USD), then {full} a month. Cancel anytime from My plan.",
  "Si en los primeros {n} días ves que no es para ti, te devolvemos el 100 %.": "If it's not for you within the first {n} days, we refund 100%.",
  "Ya entrenaste con Banana Burn y tu plan sigue guardado en tu cuenta.": "You've already trained with Banana Burn and your plan is still saved in your account.",
  "Ya arreglamos el pago de tu plan": "We fixed the payment for your plan",
  "En noviembre quisiste empezar y tu tarjeta no se guardó.": "You tried to start in November and your card wasn't saved.",
  "En noviembre quisiste empezar en Banana Burn, pero el registro de tu tarjeta no se completó. En ese momento lo hacíamos en una página aparte y no funcionó bien. Ya lo cambiamos: ahora pagas en la misma pantalla.":
    "In November you tried to start with Banana Burn, but saving your card didn't go through. Back then we did it on a separate page and it didn't work well. We changed that: now you pay on the same screen.",
  "También cambió algo: ahora pagas desde el primer día y, en lugar de una prueba, tienes garantía.": "One more change: you now pay from day one and, instead of a trial, you have a guarantee.",
  "Tus entrenos siguen guardados": "Your workouts are still saved",
  "Retoma tu plan donde lo dejaste.": "Pick up your plan where you left off.",
  "Retomar mi plan": "Pick up my plan",
  "Si quieres volver, no empiezas de cero: abres la app y sigues con tu plan.": "If you want to come back, you don't start from zero: open the app and carry on with your plan.",
  "Lo haces en casa y la app te dice cada ejercicio.": "Do it at home and the app tells you every exercise.",
  "Empezar por {first}": "Start for {first}",
  "Andrés, de Banana Burn": "Andrés, from Banana Burn",
  "Recibes este correo porque tienes una cuenta en Banana Burn y los correos de Banana Burn activados.": "You're getting this email because you have a Banana Burn account and Banana Burn emails turned on.",
  "Llevas {workouts}{extra} en tu prueba. Todo queda guardado en Progreso.": "You've done {workouts}{extra} in your trial. It's all saved in Progress.",
  "Tu primer entreno dura {min} min y lo puedes hacer hoy, también en casa.": "Your first workout takes {min} min and you can do it today, even at home.",
  "En tu prueba guardaste {workouts}{extra}. Todo eso sigue en tu cuenta.": "During your trial you saved {workouts}{extra}. All of it is still in your account.",
  " de {days} por semana": " for {days} a week",
  "Tu plan{days} sigue listo en tu cuenta, con las rutinas armadas a partir de tus datos.":
    "Your plan{days} is still ready in your account, with routines built from your details.",
  "Tu progreso te espera": "Your progress is waiting",
  "Tu prueba terminó. Elige tu plan y sigue donde quedaste.": "Your trial ended. Choose your plan and pick up where you left off.",
  [`Para seguir, elige tu plan en Mi plan. El anual aparece primero: ${ENTRENO.name} cuesta ${usd2(ENTRENO.price.anual)} al año y ${COMPLETO.name}, ${usd2(COMPLETO.price.anual)} al año. ${seasonEs}. Si prefieres mes a mes, ${ENTRENO.name} cuesta ${usd2(ENTRENO.price.mes)} y ${COMPLETO.name}, ${usd2(COMPLETO.price.mes)}.`]:
    `To keep going, choose your plan in My plan. Yearly comes first: ${TRAINING} costs ${usd2(ENTRENO.price.anual)} a year and ${FULL} costs ${usd2(COMPLETO.price.anual)} a year. ${SEASON}. If you'd rather pay month to month, ${TRAINING} costs ${usd2(ENTRENO.price.mes)} and ${FULL} costs ${usd2(COMPLETO.price.mes)}.`,
  "Precios en USD, con IVA incluido. Revisa el plan y el total antes de confirmar el pago.":
    "Prices in USD, tax included. Check the plan and the total before you confirm the payment.",
  "Elegir mi plan": "Choose my plan",
  "Último correo sobre tu prueba": "Last email about your trial",
  "Tu cuenta sigue aquí cuando quieras volver.": "Your account is still here whenever you want to come back.",
  "Este es el último correo que te enviamos sobre tu prueba.": "This is the last email we'll send you about your trial.",
  "Tu cuenta sigue abierta, con lo que guardaste. Cuando quieras seguir, elige tu plan en Mi plan: el anual aparece primero y también puedes pagar mes a mes. Precios en USD, con IVA incluido.":
    "Your account is still open, with everything you saved. When you want to keep going, choose your plan in My plan. Yearly comes first, and you can also pay month to month. Prices in USD, tax included.",

  // Regreso (#320): R1, R2 y R4
  "Recibes este correo porque terminaste tu primer entreno en Banana Burn y tienes activados los recordatorios.":
    "You're getting this email because you finished your first workout on Banana Burn and have reminders turned on.",
  "Tu entreno 2": "Your workout 2",
  "Tu entreno 3": "Your workout 3",
  "Tu entreno 2 está listo: unos {mins} min": "Your workout 2 is ready: about {mins} min",
  "Tu entreno 2 está listo": "Your workout 2 is ready",
  "Ayer hiciste el primero. El segundo ya está en tu plan.": "You did the first one yesterday. The second one is already in your plan.",
  "Ayer terminaste tu primer entreno. El segundo ya está en tu plan, ajustado con lo que anotaste.":
    "Yesterday you finished your first workout. The second one is already in your plan, adjusted to what you logged.",
  "Ayer no pudiste. Hoy son {mins} minutos": "Yesterday didn't work out. Today it's {mins} minutes",
  "Ayer no pudiste. Tu entreno 2 sigue listo": "Yesterday didn't work out. Your workout 2 is still ready",
  "Tu entreno 2 te espera, sin nada que recuperar.": "Your workout 2 is waiting, with nothing to make up.",
  "Tu entreno 2 sigue en tu plan. No tienes que recuperar nada: haces este y tu plan sigue desde ahí.":
    "Your workout 2 is still in your plan. You don't have to make up for anything: do this one and your plan picks up from there.",
  "Vas 2. El 3.º es el que hace el hábito": "That's 2. The 3rd is the one that builds the habit",
  "Ya llevas 2 entrenos. Hoy puedes hacer el tercero.": "You've done 2 workouts. Today you can do the third.",
  "Ya llevas 2 entrenos. El tercero es el que convierte esto en costumbre.": "You've done 2 workouts. The third is the one that turns this into a habit.",
  "Hoy te toca {routine}: unos {mins} minutos.": "Today it's {routine}: about {mins} minutes.",
  "Hoy te toca {routine}.": "Today it's {routine}.",
  "La vez pasada hiciste {exercise} con {load}; hoy toca {next}.": "Last time you did {exercise} with {load}; today it's {next}.",
  "La vez pasada hiciste {exercise} con {load}.": "Last time you did {exercise} with {load}.",
  "Ábrelo cuando tengas un rato hoy. Coach Banana te dice cada ejercicio, cuántas veces y cuándo descansar.":
    "Open it when you have a few minutes today. Coach Banana tells you each exercise, how many reps and when to rest.",
  "Empezar mi entreno 2": "Start my workout 2",
  "Empezar mi entreno 3": "Start my workout 3",
  // Regreso: R3, texto plano de Andrés
  "¿Qué te frenó para volver?": "What kept you from coming back?",
  "Hola, {name}:": "Hi {name},",
  "Hola:": "Hi,",
  "Soy Andrés, de Banana Burn. Vi que hace unos días hiciste tu primer entreno y todavía no el segundo.":
    "I'm Andrés, from Banana Burn. I saw that you did your first workout a few days ago and haven't done the second one yet.",
  "Te quiero hacer una sola pregunta: ¿qué te frenó para volver?": "I want to ask you just one question: what kept you from coming back?",
  "Respóndeme este correo con lo que sea, aunque sea una línea. Lo leo yo y me sirve para mejorar la app.":
    "Reply to this email with anything, even one line. I read it myself, and it helps me make the app better.",
  "Si no quieres recibir más correos como este: {url}": "If you don't want more emails like this one: {url}",

  // Meta semanal
  "Tu meta de la semana": "Your weekly goal",
  "Recibes este correo porque entrenas con Banana Burn y tienes activados los recordatorios.":
    "You're getting this email because you train with Banana Burn and have reminders turned on.",
  "Todavía llegas a tu meta de la semana": "You can still hit your weekly goal",
  "Llevas {count} de {goal} entrenos.": "You've done {count} of {goal} workouts.",
  " Hoy son {mins} minutos.": " Today's workout takes {mins} minutes.",
  "Esta semana llevas {count} de {goal} entrenos. Todavía te alcanzan los días para cumplir tu meta.":
    "This week you've done {count} of {goal} workouts. There are still enough days left to hit your goal.",
  "El de hoy son {mins} minutos. ": "Today's workout takes {mins} minutes. ",
  "Coach Banana te dice cada ejercicio, cuántas veces y cuándo descansar.": "Coach Banana tells you each exercise, how many reps and when to rest.",
  "Si hoy no puedes, no pasa nada: descansar también es parte del plan.": "If you can't today, that's fine. Rest is part of the plan too.",
  "Empezar mi entreno de hoy": "Start today's workout",

  // Activación: A0, A1 y A2
  "Tu primer entreno": "Your first workout",
  "Recibes este correo porque creaste tu cuenta en Banana Burn y tienes activados los recordatorios.":
    "You're getting this email because you created a Banana Burn account and have reminders turned on.",
  "Empezar mi entreno": "Start my workout",
  "Tu primer entreno: 12 minutos en casa": "Your first workout: 12 minutes at home",
  "Puedes hacerlo ahora, sin ir al gimnasio.": "You can do it now, without going to the gym.",
  "Tu primer entreno dura 12 minutos y lo puedes hacer en casa ahora.": "Your first workout takes 12 minutes and you can do it at home right now.",
  "Abre la sesión, sigue las indicaciones de cada ejercicio y avanza a tu ritmo. No tienes que resolver toda la semana hoy: empieza con este entreno.":
    "Open the session, follow the cues for each exercise and go at your own pace. You don't have to figure out the whole week today. Start with this workout.",
  "Al terminar, guarda la sesión para que tu primer paso quede registrado.": "When you finish, save the session so your first step is logged.",
  "Lo difícil es empezar": "Starting is the hard part",
  "Hoy empieza con un entreno de 12 minutos.": "Today, start with a 12-minute workout.",
  "A veces cuesta más empezar que encontrar tiempo.": "Sometimes starting is harder than finding the time.",
  "Hoy no necesitas ir al gimnasio ni reservar una hora. Tu primer entreno son 12 minutos en casa, con las indicaciones de cada ejercicio en el celular.":
    "Today you don't need to go to the gym or set aside an hour. Your first workout is 12 minutes at home, with the cues for each exercise on your phone.",
  "Empieza a tu ritmo. Al terminar, guarda tu sesión: ya tendrás un punto de partida.": "Go at your own pace. When you finish, save your session and you'll have a starting point.",
  "Hoy también puedes empezar": "You can still start today",
  "Tu primer entreno sigue siendo un paso pequeño: 12 minutos.": "Your first workout is still a small step: 12 minutes.",
  "Si todavía no encontraste el momento, hoy puedes empezar en casa con 12 minutos.": "If you haven't found the time yet, today you can start at home with 12 minutes.",
  "La sesión te muestra qué hacer en cada ejercicio. Sigue las indicaciones, avanza a tu ritmo y guarda el entreno al terminar.":
    "The session shows you what to do in each exercise. Follow the cues, go at your own pace and save the workout when you finish.",
  "No necesitas recuperar los días que pasaron. Empieza por hoy.": "You don't need to make up for the days that went by. Start with today.",

  // Rescate del paso de la tarjeta (#325)
  "Tu plan ya está armado: falta un paso": "Your plan is ready: one step left",
  "Deja tu tarjeta y empiezas tus 7 días gratis.": "Add your card and your 7 free days begin.",
  "Para empezar tu prueba solo falta dejar tu tarjeta. Tu plan te espera en el mismo paso donde lo dejaste.":
    "To start your trial, all that's left is adding your card. Your plan is waiting at the same step where you left it.",
  "Tu primer entreno de 12 min te está esperando": "Your first 12-minute workout is waiting for you",
  "Deja tu tarjeta y hazlo hoy, también en casa.": "Add your card and do it today, even at home.",
  "Tu primer entreno dura 12 minutos y lo puedes hacer en casa. Para abrirlo solo falta dejar tu tarjeta.":
    "Your first workout takes 12 minutes and you can do it at home. To open it, all that's left is adding your card.",
  "Tu primer entreno te está esperando": "Your first workout is waiting for you",
  "Deja tu tarjeta y hazlo hoy.": "Add your card and do it today.",
  "Tu primer entreno dura hasta 15 minutos, con las indicaciones de cada ejercicio en el celular. Para abrirlo solo falta dejar tu tarjeta.":
    "Your first workout takes up to 15 minutes, with the cues for each exercise on your phone. To open it, all that's left is adding your card.",
  "Dejar mi tarjeta": "Add my card",
  // #357: rescate con pago desde el día 1.
  "Empieza hoy: tu primer mes cuesta 50 % menos y tienes garantía de 7 días.": "Start today: your first month is 50% off and you get a 7-day guarantee.",
  "Para empezar solo falta tu pago. Tu plan te espera en el mismo paso donde lo dejaste.": "All that's left is your payment. Your plan is waiting right where you left it.",
  "Empieza hoy y hazlo también en casa.": "Start today, you can even do it at home.",
  "Tu primer entreno dura 12 minutos y lo puedes hacer en casa. Se abre en cuanto empiezas tu plan.": "Your first workout takes 12 minutes and you can do it at home. It opens as soon as you start your plan.",
  "Empieza hoy y hazlo hoy mismo.": "Start today and do it today.",
  "Tu primer entreno dura hasta 15 minutos, con las indicaciones de cada ejercicio en el celular. Se abre en cuanto empiezas tu plan.": "Your first workout takes up to 15 minutes, with cues for every exercise on your phone. It opens as soon as you start your plan.",
  "Empezar mi plan": "Start my plan",
  "Hoy pagas tu primer mes con 50\u00a0% de descuento: {entreno} con Entreno o {completo} con Entreno + Nutrición (o el año a precio completo).": "Today you pay your first month at 50% off: {entreno} for Training or {completo} for Training + Nutrition (or the full year).",
  "Garantía de 7 días: si no es para ti, pides tu devolución en Mi plan y te devolvemos el 100\u00a0%.": "7-day guarantee: if it's not for you, ask for your refund in My plan and we give you 100% back.",
  "Recibes este correo porque armaste tu plan en Banana Burn sin terminar de empezarlo y tienes activados los recordatorios.": "You're getting this email because you built your plan on Banana Burn without starting it and you have reminders turned on.",
  "Hoy no se cobra nada. Tienes 7 días gratis y te avisamos 2 días antes del cobro.": "You won't be charged today. You get 7 free days and we'll remind you 2 days before the charge.",
  "El día 8 se cobra el primer mes de tu plan con 50\u00a0% de descuento: {entreno} con Entreno o {completo} con Entreno + Nutrición. Si eliges el plan anual, se cobra su precio completo.":
    "On day 8 we charge your plan's first month at 50\u00a0% off: {entreno} for Training or {completo} for Training + Nutrition. If you choose the yearly plan, we charge its full price.",
  "Cancelas cuando quieras desde Mi plan.": "Cancel anytime from My plan.",
  "Tu plan para {goal} ya está armado: {days} entrenos por semana, con tus pesos y tu nivel.": "Your plan to {goal} is ready: {days} workouts a week, built around your weights and your level.",
  "Tu plan ya está armado con tus días, tus pesos y tu nivel.": "Your plan is ready, built around your days, your weights and your level.",
  "bajar grasa": "lose fat",
  "bajar grasa y ganar músculo": "lose fat and build muscle",
  "ganar fuerza": "get stronger",
  "Tu plan": "Your plan",
  "Recibes este correo porque armaste tu plan en Banana Burn sin terminar de dejar tu tarjeta y tienes activados los recordatorios.":
    "You're getting this email because you built your plan on Banana Burn without finishing adding your card, and you have reminders turned on.",

  // Cancelación (#326): cobro de la prueba cancelado y plan pagado cancelado
  "Plan": "Plan",
  "Volver a mi plan": "Go back to my plan",
  "Recibes este correo como confirmación de un cambio en tu plan.": "You're getting this email to confirm a change to your plan.",
  "Cancelaste tu plan: no se te cobrará": "You canceled your plan: you won't be charged",
  "Sigues con acceso hasta el {date}. No se hará ningún cobro.": "You keep access until {date}. No charge will be made.",
  "No se hará ningún cobro.": "No charge will be made.",
  "Listo, no se te cobrará": "Done, you won't be charged",
  "{name}, cancelaste <b>{plan}</b> antes del cobro. No se hará ningún cargo a tu tarjeta.": "{name}, you canceled <b>{plan}</b> before the charge. Your card won't be charged.",
  "{name}, cancelaste {plan} antes del cobro. No se hará ningún cargo.": "{name}, you canceled {plan} before the charge. No charge will be made.",
  "Tu tarjeta sigue guardada por si decides volver; puedes quitarla desde Mi plan.": "Your card is still saved in case you come back; you can remove it from My plan.",
  "Quitamos tu tarjeta guardada.": "We removed your saved card.",
  "Para volver, abre Mi plan y elige tu plan. Tus entrenos y tu progreso quedan guardados y retomas donde ibas.":
    "To come back, open My plan and choose your plan. Your workouts and progress stay saved and you pick up where you left off.",
  "Sigues con acceso hasta el <b>{date}</b>.": "You keep access until <b>{date}</b>.",
  "Sigues con acceso hasta el {date}.": "You keep access until {date}.",
  "Cancelaste tu plan de Banana Burn": "You canceled your Banana Burn plan",
  "Sigues con acceso hasta el {date}. No se renueva.": "You keep access until {date}. It won't renew.",
  "No se renueva. Tu progreso queda guardado.": "It won't renew. Your progress stays saved.",
  "Gracias por entrenar conmigo. Tus récords te esperan cuando quieras volver.": "Thanks for training with me. Your records will be waiting whenever you come back.",
  "Listo, cancelaste tu plan": "Done, you canceled your plan",
  "{name}, confirmamos la cancelación de <b>{plan}</b>. No se harán más cobros.": "{name}, we confirm that <b>{plan}</b> is canceled. There will be no more charges.",
  "{name}, confirmamos la cancelación de {plan}. No se harán más cobros.": "{name}, we confirm that {plan} is canceled. There will be no more charges.",
  "Para volver, abre Mi plan y elige tu plan. Tus entrenos, récords y pesajes quedan guardados y retomas donde ibas.":
    "To come back, open My plan and choose your plan. Your workouts, records and weigh-ins stay saved and you pick up where you left off.",
  "Sigues con acceso hasta el <b>{date}</b>. No se renueva.": "You keep access until <b>{date}</b>. It won't renew.",
  "Tu plan de Banana Burn se canceló": "Your Banana Burn plan was canceled",
  "No pudimos cobrar la renovación. Tu progreso queda guardado.": "We couldn't charge the renewal. Your progress stays saved.",
  "Tu plan se canceló": "Your plan was canceled",
  "{name}, no pudimos cobrar la renovación de <b>{plan}</b> y el plan se canceló. No se harán más cobros.": "{name}, we couldn't charge the renewal of <b>{plan}</b>, so the plan was canceled. There will be no more charges.",
  "{name}, no pudimos cobrar la renovación de {plan} y el plan se canceló. No se harán más cobros.": "{name}, we couldn't charge the renewal of {plan}, so the plan was canceled. There will be no more charges.",
  "¿Nos cuentas por qué te vas? Responde este correo; lo leemos todo y nos ayuda a mejorar.": "Can you tell us why you're leaving? Reply to this email; we read everything and it helps us improve.",
  // Primer minuto con Coach Banana (20 dic 2026)
  "Hiciste tu primer ejercicio. El resto te espera": "You did your first exercise. The rest is waiting",
  "Ya calentaste con Coach Banana. Tu primer entreno sigue a medias.": "You warmed up with Coach Banana. Your first workout is still half done.",
  "Ya hiciste tu calentamiento conmigo. El resto de tu primer entreno está armado y te espera: retómalo donde lo dejaste.": "You already warmed up with me. The rest of your first workout is ready and waiting: pick it up where you left off.",
  "Tu primer entreno sigue a medias": "Your first workout is still half done",
  "Empezaste con 8 sentadillas. Ciérralo hoy.": "You started with 8 squats. Finish it today.",
  "Empezaste con 8 sentadillas y lo hiciste bien. Lo más difícil, empezar, ya pasó: hoy cerramos tu primer entreno completo.": "You started with 8 squats and you did great. The hardest part, starting, is done: today we finish your full first workout.",
};
