"use client";
// SOLO PARA REVISAR EN LA VISTA PREVIA DE VERCEL. Se borra antes de abrir el PR.
import { AnonPlanReady } from "@/app/bienvenida/plan-listo";
import { planWeek, scheduleFor } from "@/lib/engine";
export default function P() {
  const full = { name: "Andrés", goal: "grasa", sex: "m", dob: "1999-01-01", heightCm: 175, weight: 85, goalWeight: 78, goalDate: "2027-04-01", days: 4, equipment: "gym", level: "principiante", minutes: 45, consent: true, glp1: false, glp1Med: "otro", glp1Dow: null } as never;
  return <AnonPlanReady locale="es-419" units="metric" full={full} tg={{ kcal: 2100, protein: 150 }} week={planWeek(0, scheduleFor(4), { equipment: "gym", level: "principiante", minutes: 45 })} pace={null} priceLine="Primer mes $4.99, luego $9.99. Cancelas cuando quieras." proof={null} onBack={() => {}} />;
}
