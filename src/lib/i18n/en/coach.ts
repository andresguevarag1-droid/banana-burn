// El chat del coach en inglés: la pantalla, el cupo, los errores, las urgencias y los comentarios al terminar un entreno.
// Las respuestas del modelo no pasan por aquí: salen en inglés por sus instrucciones (coachSystemBlocks en src/lib/coach.ts).
export const COACH: Record<string, string> = {
  // Saludo
  "¡Hola, {name}!": "Hi, {name}!", "¡Hola!": "Hi!", "Soy {name}, tu coach en **{program}**.": "I'm {name}, your coach in **{program}**.",
  "Hoy es **descanso activo**: camina y estira.": "Today is **active rest**: walk and stretch.",
  "Ya hiciste **{name}** hoy. Buen trabajo.": "You already did **{name}** today. Good work.",
  "Hoy te toca **{name}** ({n} ejercicios).": "Today is **{name}** ({n} exercises).",
  "Ayer descansaste: llegas con energía.": "You rested yesterday, so you come in with energy.",
  "Ayer fue {name}: hoy trabajas otros músculos.": "Yesterday was {name}: today you work other muscles.",
  "- Te faltan **{n} g de proteína** hoy.": "- You have **{n} g of protein** to go today.", "- Proteína del día completa.": "- You hit your protein for the day.",
  "- Llevas **{n} {days} de racha**.": "- Your streak is at **{n} {days}**.", "- Llevas **{n} {days} de racha** (regístrate hoy para no perderla).": "- Your streak is at **{n} {days}** (log something today to keep it).", "- Hoy empieza tu racha.": "- Your streak starts today.",
  "- Te faltan **{w}** para tu meta.": "- You have **{w}** to go to your goal.", "- Ya llegaste a tu meta de peso.": "- You reached your goal weight.", "¿En qué te ayudo?": "How can I help?",
  // Preguntas sugeridas
  "¿Cómo sé si hago bien {ex}?": "How do I know if I'm doing the {ex} right?", "No hay equipo libre para {ex}, ¿qué hago?": "The equipment for {ex} is taken. What should I do?",
  "¿Qué hago en mi día de descanso?": "What should I do on my rest day?", "Me faltan {n} g de proteína, ¿qué ceno?": "I have {n} g of protein to go. What should I eat for dinner?", "¿Qué como antes de entrenar?": "What should I eat before training?",
  "¿Cómo activo bien el abdomen sin forzar el cuello?": "How do I engage my abs without straining my neck?", "¿Cómo mejoro mi técnica en sentadilla?": "How do I improve my squat form?",
  "Siento que me estanqué, ¿qué ajusto?": "I feel stuck. What should I adjust?", "Me molesta la espalda baja en los abdominales": "My lower back bothers me during ab exercises", "Me duele el hombro en press banca": "My shoulder hurts on the bench press",
  "¿A qué ritmo hago mi carrera larga?": "What pace should I run my long run at?", "¿Qué como la noche antes de mi carrera?": "What should I eat the night before my race?", "Me molesta la pantorrilla al correr, ¿qué ajusto?": "My calf bothers me when I run. What should I adjust?",
  // La burbuja del primer entreno
  "Me fue bien en mi primer entreno. ¿Qué sigue ahora?": "My first workout went well. What's next?",
  "Me costó mi primer entreno. ¿Cómo hago para que el próximo sea más llevadero?": "My first workout was hard. How do I make the next one more manageable?",
  "No sé usar una de las máquinas de mi entreno. ¿Me explicas cómo se usa?": "I don't know how to use one of the machines in my workout. Can you explain how it works?",
  "No sé si hice bien los ejercicios de mi primer entreno. ¿Cómo reviso mi técnica?": "I'm not sure I did the exercises in my first workout right. How do I check my form?",
  // Pantalla
  "Conoce tu plan, tu peso y tus entrenos": "Knows your plan, your weight and your workouts", "Puede equivocarse y no sustituye el consejo médico.": "Can make mistakes and doesn't replace medical advice.",
  "Nueva conversación": "New conversation", "El coach se está configurando": "Your coach is being set up",
  "Estamos terminando de conectar a {coach}. Mientras tanto, tu rutina, tus cargas y tu plan siguen funcionando como siempre.": "We're finishing connecting {coach}. Meanwhile, your workouts, your weights and your plan keep working as usual.",
  "Preguntas sugeridas": "Suggested questions", "El coach está escribiendo": "Your coach is typing", "Escríbele a tu coach…": "Message your coach…", "Mensaje": "Message", "Enviar": "Send",
  // Cupo
  "Te queda 1 pregunta hoy": "You have 1 question left today", "Te quedan {n} preguntas hoy": "You have {n} questions left today", "Usaste todas tus preguntas de hoy": "You've used all your questions for today", "Usaste todas tus preguntas de este mes": "You've used all your questions for this month",
  "Usaste tus preguntas del mes": "You've used your questions for the month", "{coach} vuelve hoy más tarde": "{coach} is back later today", "{coach} descansa hasta mañana": "{coach} is resting until tomorrow",
  "Ya usaste tus {n} preguntas de este mes.": "You've used your {n} questions for this month.", "Ya usaste tus {n} preguntas de hoy.": "You've used your {n} questions for today.", "Tus preguntas se renuevan": "Your questions renew",
  "Tus preguntas se renuevan a medianoche, hora de Costa Rica.": "Your questions renew at midnight, Costa Rica time.", "Tu rutina, tus cargas y tu progreso siguen funcionando como siempre.": "Your workouts, your weights and your progress keep working as usual.",
  "¿Necesitas más preguntas?": "Need more questions?", "Entreno + Nutrición incluye hasta {day} preguntas al día y {month} al mes, y {coach} también te ayuda con tu comida.": "Training + Nutrition includes up to {day} questions a day and {month} a month, and {coach} helps you with your food too.",
  "Sin enviar: podrás enviarla cuando se renueven tus preguntas.": "Not sent: you can send it when your questions renew.",
  // Errores
  "No se guardó tu permiso. Intenta de nuevo.": "Your permission wasn't saved. Try again.", "La respuesta se cortó antes de terminar.": "The answer was cut off before it finished.", "Se cortó la respuesta. Intenta de nuevo.": "The answer was cut off. Try again.",
  "No pudimos conectar con el coach. Revisa tu conexión e intenta de nuevo.": "We couldn't reach your coach. Check your connection and try again.", "Tu sesión expiró. Vuelve a entrar para seguir hablando con el coach.": "Your session expired. Sign in again to keep talking to your coach.",
  "No pudimos verificar esta página. Recárgala e intenta de nuevo.": "We couldn't verify this page. Reload it and try again.", "Tu prueba gratis terminó. Elige un plan para seguir hablando con el coach.": "Your free trial has ended. Choose a plan to keep talking to your coach.",
  "Tu mensaje es muy largo. Resúmelo un poco y vuelve a enviarlo.": "Your message is too long. Shorten it a little and send it again.", "No pudimos leer tu mensaje. Escríbelo de nuevo.": "We couldn't read your message. Please write it again.", "Vas muy rápido. Espera un momento e intenta de nuevo.": "You're going too fast. Wait a moment and try again.",
  "Estás mandando mensajes muy seguido. Espera un momento y vuelve a preguntar.": "You're sending messages too quickly. Wait a moment and ask again.",
  "El coach no está disponible ahora. Intenta en un momento.": "Your coach isn't available right now. Try again in a moment.", "El coach tuvo un problema al responder. Intenta de nuevo.": "Your coach had a problem answering. Try again.", "El coach se está configurando. Vuelve en un rato.": "Your coach is being set up. Come back in a while.",
  "El coach tiene mucha demanda hoy y llegó a su límite diario. Vuelve mañana y seguimos.": "Your coach is in high demand today and reached the daily limit. Come back tomorrow and we'll continue.",
  // Urgencias (texto fijo, revisado)
  "al **{n}**": "**{n}**", "al número de emergencias de tu país (**911** en la mayoría de Latinoamérica, **112** en España)": "your local emergency number (**911** in the US and most of Latin America, **112** in Spain)",
  "la línea **988** (también en español)": "the **988 Suicide & Crisis Lifeline** (also in Spanish)", "la **Línea de la Vida (800 911 2000)**": "**Línea de la Vida (800 911 2000)**", "la **Línea Aquí Estoy (1322)**": "**Línea Aquí Estoy (1322)**",
  "la línea de prevención del suicidio **\\*4141**": "the suicide prevention line **\\*4141**", "la línea **135** (o **0800 345 1435** desde todo el país)": "the **135** line (or **0800 345 1435** from anywhere in the country)", "la **Línea 113, opción 5**": "**Línea 113, option 5**", "la **Línea 024**": "**Línea 024**",
  "Gracias por contármelo. No estás solo/a. Si estás en peligro ahora, llama {sos}.": "Thank you for telling me. You're not alone. If you're in danger right now, call {sos}.",
  "También puedes llamar a {crisis} para hablar con alguien ya.": "You can also call {crisis} to talk to someone now.", "También puedes buscar ayuda en una línea de apoyo emocional de tu país o con alguien de confianza.": "You can also reach out to an emotional support line in your country or to someone you trust.", "Si quieres, también te escucho aquí.": "If you want, I'm here to listen too.",
  "**Para de entrenar ahora.** Dolor de pecho, falta de aire o desmayo pueden ser una urgencia. Siéntate, no sigas y llama {sos} si no se pasa en unos minutos o empeora. Antes de volver a entrenar, consúltalo con un médico.":
    "**Stop training now.** Chest pain, shortness of breath or fainting can be an emergency. Sit down, don't continue, and call {sos} if it doesn't go away in a few minutes or gets worse. See a doctor before you train again.",
  "**Eso no es algo para manejar en casa.** Dolor abdominal fuerte o persistente, vómitos que no paran o piel/ojos amarillos necesitan **atención médica hoy** (si es intenso, ve a emergencias o llama {sos}). Avísale también al médico que te receta el medicamento.":
    "**This isn't something to handle at home.** Strong or persistent abdominal pain, vomiting that won't stop, or yellow skin or eyes need **medical care today** (if it's intense, go to the emergency room or call {sos}). Also tell the doctor who prescribes your medication.",
  // Respuestas de ejemplo (solo modo demo)
  "¡Claro! En el entreno toca el botón **Cambiar** del ejercicio: te muestro opciones que trabajan el mismo músculo con tu equipo. Mantén las mismas series y anota el peso nuevo; el motor recalibra solo la próxima vez.":
    "Sure! In your workout, tap the exercise's **Change** button: I'll show you options that work the same muscle with your equipment. Keep the same sets and log the new weight; your plan adjusts on its own next time.",
  "Para cerrar la proteína del día, tres opciones fáciles:\n- **Pescado 200 g + yuca o papa + ensalada** (~45 g P)\n- **Pechuga 180 g con arroz, frijoles y ensalada**, mitad de arroz (~50 g P)\n- **3 huevos + 100 g de queso fresco + tortilla o arepa** (~40 g P)":
    "To finish your protein for the day, three easy options:\n- **7 oz of fish + yuca or potato + salad** (~45 g P)\n- **6 oz of chicken breast with rice, beans and salad**, half the rice (~50 g P)\n- **3 eggs + 3.5 oz of fresh cheese + tortilla or arepa** (~40 g P)",
  "Si es dolor agudo, punzante o en una articulación, **para ese ejercicio hoy** y consulta a un fisio o médico. Si es solo agujeta (dolor muscular difuso de 1 a 3 días), puedes entrenar con **modo suave**. ¿Dónde lo sientes y desde cuándo?":
    "If it's a sharp, stabbing or joint pain, **stop that exercise today** and see a physical therapist or doctor. If it's just soreness (general muscle ache for 1 to 3 days), you can train **easy**. Where do you feel it, and since when?",
  "Primero confirmemos la tendencia: pésate 4 mañanas esta semana, en ayunas. Si en 2 semanas no se mueve:\n- **−100 kcal** al día (media taza de arroz menos en la cena)\n- **+2,000 pasos** al día\n- Mantén la proteína alta para no perder músculo.":
    "Let's confirm the trend first: weigh yourself 4 mornings this week, before breakfast. If it doesn't move in 2 weeks:\n- **−100 kcal** a day (half a cup less rice at dinner)\n- **+2,000 steps** a day\n- Keep your protein high so you don't lose muscle.",
  "Hoy te toca la rutina del día. Concéntrate en la técnica, controla la bajada y termina cada serie con 1-2 reps en reserva. Después, proteína en la próxima hora. (Vista previa: respuestas de ejemplo.)":
    "You have today's workout. Focus on your form, control the way down, and finish each set with 1-2 reps in reserve. Then get some protein within the next hour. (Preview: sample answers.)",
  // Comentario al terminar un entreno
  "Récord en {list}. Eso es fuerza nueva, no suerte.": "New record on {list}. That's new strength, not luck.", "Completaste todas las series. Así se construye el cuerpo que buscas.": "You finished every set. That's how you build the body you want.",
  "Hiciste {a} de {b} series. Un entreno incompleto vale mil veces más que uno que no se hizo.": "You did {a} of {b} sets. An unfinished workout is worth a thousand times more than one you skipped.",
  "Marcaste varias series como muy fáciles: la próxima vez {coach} te sube la exigencia.": "You marked several sets as very easy: next time {coach} will make it harder.", "Si se sintió aburrido, prueba un reto o cambia un ejercicio con el botón Cambiar la próxima vez.": "If it felt boring, try a challenge or swap an exercise with the Change button next time.",
  "Racha de {n} días. Mañana la seguimos.": "{n}-day streak. We'll keep it going tomorrow.", "Ahora: una comida con proteína en la próxima hora y a dormir 7-9 h.": "Now: a meal with protein within the next hour, and 7-9 h of sleep.",
};
