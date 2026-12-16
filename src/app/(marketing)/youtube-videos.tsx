"use client";
// 15 dic 2026: los capítulos de la serie "Del Nuevo a Coach" (canal @bananaburnapp) en la portada; los Shorts no van aquí. Se muestra solo la miniatura y el reproductor
// (youtube-nocookie) se carga al tocar: la portada no descarga el reproductor de YouTube si nadie lo pide.
import { useState } from "react";
import { ArrowRight, Play } from "@/components/icons";

type Video = { id: string; title: string };
export const CHANNEL_URL = "https://www.youtube.com/@bananaburnapp?sub_confirmation=1";
/** Solo capítulos públicos de la serie, en orden. Al publicar uno nuevo, se agrega aquí (los Shorts no). */
export const YT_VIDEOS: Video[] = [
  { id: "XYWXk8bZjM0", title: "Capítulo 1: Yo también era El Nuevo" },
];

function Player({ v }: { v: Video }) {
  const [on, setOn] = useState(false);
  return (
    <figure className="w-full">
      <div className="relative overflow-hidden rounded-[1.5rem] bg-ink shadow-lift aspect-video">
        {on ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`}
            title={v.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="absolute inset-0 size-full"
          />
        ) : (
          <button type="button" onClick={() => setOn(true)} data-cta={`yt-${v.id}`} aria-label={`Ver: ${v.title}`} className="group absolute inset-0 size-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- miniatura externa de YouTube, sin optimizar */}
            <img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" className="size-full object-cover opacity-90 transition-opacity group-hover:opacity-100" />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid size-16 place-items-center rounded-full bg-banana text-ink shadow-lift transition-transform group-active:scale-95"><Play weight="fill" aria-hidden className="ml-1 size-7" /></span>
            </span>
          </button>
        )}
      </div>
      <figcaption className="mt-3 text-base font-bold text-ink text-pretty">{v.title}</figcaption>
    </figure>
  );
}

export function YoutubeSection() {
  if (!YT_VIDEOS.length) return null;
  return (
    <section id="videos" aria-labelledby="videos-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
      <h2 id="videos-t" className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-ink text-balance">Del Nuevo a Coach: la serie.</h2>
      <p className="mt-5 max-w-[58ch] text-lg sm:text-xl text-muted leading-relaxed text-pretty">Coach Banana también fue El Nuevo: no sabía qué hacer en el gym. Cada capítulo cuenta un paso de su camino y te deja un reto para tu semana. Gratis en YouTube.</p>
      <div className={`mt-8 grid items-start gap-6 ${YT_VIDEOS.length > 1 ? "sm:grid-cols-2" : "max-w-3xl"}`}>
        {YT_VIDEOS.map((v) => <Player key={v.id} v={v} />)}
      </div>
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" data-cta="yt-canal" className="pressable mt-6 inline-flex h-12 items-center gap-2 rounded-full border-2 border-ink px-6 text-base font-extrabold text-ink">Ver más capítulos en YouTube <ArrowRight weight="bold" aria-hidden className="size-5" /></a>
    </section>
  );
}
