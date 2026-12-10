// Puntuación de títulos grandes. En Plus Jakarta Sans a peso 800 el punto y la coma traen 0,12 em de aire a la
// izquierda y la fuente no tiene ajuste (kerning) entre letra y punto: en un título de 40 px "peso." se ve "peso .",
// como si hubiera un espacio. Tp envuelve el punto o la coma que va pegado a una letra y lo acerca (.punct en
// globals.css). Solo cambia el dibujo: el texto, el lector de pantalla y lo que se copia siguen igual.
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

const PUNCT = /(?<=[\p{L}\p{N}])([.,])(?=\s|$)/u;

function split(text: string, key: string): ReactNode[] {
  return text.split(PUNCT).map((part, i) => (i % 2 ? <span key={`${key}-${i}`} className="punct">{part}</span> : part));
}

function fit(node: ReactNode, key: string): ReactNode {
  if (typeof node === "string") return split(node, key);
  // Un nivel hacia adentro: "8 semanas para <span>bajar grasa</span>." o un resaltado que termina en punto.
  if (isValidElement<{ children?: ReactNode }>(node) && typeof node.props.children === "string")
    return cloneElement(node as ReactElement<{ children?: ReactNode }>, undefined, split(node.props.children, key));
  return node;
}

export function Tp({ children }: { children: ReactNode }) {
  return <>{Children.toArray(children).flatMap((c, i) => fit(c, String(i)))}</>;
}
