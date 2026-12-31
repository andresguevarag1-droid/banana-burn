import { redirect } from "next/navigation";
import { Logo } from "@/components/brand";
import { getViewer } from "@/lib/supabase/server";
import { requestPlatform } from "@/lib/platform-server";
import { getLocale } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/provider";
import { NATIVE_AUTH, socialButtonsFor } from "@/lib/native/auth-options";
import { isAppleRelay } from "@/lib/unir-cuenta";
import { JoinForm } from "./join-form";

export const metadata = { title: "Usar mi otra cuenta", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Para quien ya tenía cuenta con otro correo (típico de "Ocultar mi correo" de Apple). Llega recién creada (?nuevo=1) o desde Mi plan. */
export default async function Unir({ searchParams }: { searchParams: Promise<{ nuevo?: string }> }) {
  const v = await getViewer();
  if (!v) redirect("/entrar");
  if (v.demo) redirect("/app");
  const canLink = socialButtonsFor(await requestPlatform(), NATIVE_AUTH, false).apple;
  return (
    <div className="min-h-dvh flex flex-col px-5 sm:px-10 py-6">
      <header><Logo /></header>
      <main className="flex-1 grid place-items-center py-10">
        <div className="w-full max-w-[400px]">
          <LocaleProvider locale={await getLocale()}><JoinForm fresh={(await searchParams).nuevo === "1"} email={isAppleRelay(v.email) ? null : v.email} canLink={canLink} /></LocaleProvider>
        </div>
      </main>
    </div>
  );
}
