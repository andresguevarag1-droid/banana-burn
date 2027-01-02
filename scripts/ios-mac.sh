#!/usr/bin/env bash
# Prepara la app de iPhone en una Mac y la deja abierta en el simulador y en Xcode.
# Lo usa "Abrir app de iPhone.command" (doble clic) y también CI, para que estos pasos siempre estén probados.
# Variables opcionales: BB_DERIVED (carpeta de compilación) y BB_SIN_ABRIR=1 (no abre simulador ni Xcode).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
project="ios/App/App.xcodeproj"
id="app.bananaburn"
log="$(mktemp -t bananaburn)"

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
die() { printf '\n\033[1;31mNo se pudo: %s\033[0m\n' "$1"; [ -n "${2:-}" ] && printf '%s\n' "$2"; exit 1; }
# Corre un paso largo; si falla, muestra el motivo real.
run() {
  local what="$1"; shift
  "$@" >"$log" 2>&1 && return 0
  echo; grep -iE "error|fatal|could not|cannot" "$log" | sort -u | head -15; echo "--- final del registro"; tail -15 "$log"
  return 1
}

[ "$(uname)" = "Darwin" ] || die "esto solo funciona en una Mac."

# Al abrir con doble clic, la Terminal puede no encontrar Node.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null && [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; fi
command -v node >/dev/null || die "falta Node.js." "Instálalo desde https://nodejs.org (versión 22 o más nueva) y vuelve a abrir este archivo."
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || die "tu Node.js es $(node -v)." "Instala la versión 22 o más nueva desde https://nodejs.org y vuelve a abrir este archivo."

# Con las herramientas sueltas de Apple no alcanza: hace falta Xcode completo.
if ! xcodebuild -version >/dev/null 2>&1; then
  export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"
  xcodebuild -version >/dev/null 2>&1 || die "Xcode no está listo." "Ábrelo una vez, acepta lo que pida, espera a que termine de instalar y vuelve a abrir este archivo."
fi
xcodebuild -version | head -1

if [ -z "${BB_SIN_ABRIR:-}" ] && pgrep -xq Xcode; then
  say "Cerrando Xcode (si pregunta por cambios, guárdalos)"
  osascript -e 'tell application "Xcode" to quit' >/dev/null 2>&1
  for _ in $(seq 1 30); do pgrep -xq Xcode || break; sleep 1; done
  pgrep -xq Xcode && die "Xcode sigue abierto." "Ciérralo con Comando + Q y vuelve a abrir este archivo."
fi

echo "No abras Xcode mientras tanto: se abre solo al final."
say "1 de 4. Instalando las piezas de la app (1 a 3 minutos)"
run npm npm ci --no-audit --no-fund || die "no se instalaron las piezas." "Revisa tu internet y vuelve a abrir este archivo."
run sync npm run native:sync || die "no se preparó el proyecto de iPhone."

say "2 de 4. Descargando los paquetes de Apple (1 a 5 minutos)"
derived=(); [ -n "${BB_DERIVED:-}" ] && derived=(-derivedDataPath "$BB_DERIVED")
resolve() { run paquetes xcodebuild -resolvePackageDependencies -project "$project" -scheme App ${derived[@]+"${derived[@]}"}; }
if ! resolve; then
  say "Reintento con una copia limpia"
  # Solo la carpeta de compilación de ESTE proyecto: Xcode la vuelve a crear.
  for d in "$HOME/Library/Developer/Xcode/DerivedData"/App-*; do
    [ "$(plutil -extract WorkspacePath raw "$d/info.plist" 2>/dev/null)" = "$PWD/$project" ] && rm -rf "$d"
  done
  resolve || die "no se descargaron los paquetes." "Revisa tu internet y vuelve a abrir este archivo. Si se repite, manda una captura de esta ventana."
fi

say "3 de 4. Compilando (la primera vez, 3 a 10 minutos)"
build=(xcodebuild -project "$project" -scheme App -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' ${derived[@]+"${derived[@]}"} CODE_SIGNING_ALLOWED=NO)
run compilar "${build[@]}" build || die "no compiló." "Manda una captura de esta ventana."
app="$("${build[@]}" -showBuildSettings 2>/dev/null | awk -F' = ' '$1 ~ /^ *TARGET_BUILD_DIR$/ {print $2; exit}')/App.app"
[ -d "$app" ] || die "no encontré la app compilada."
echo "Compiló bien: $app"
[ -n "${BB_SIN_ABRIR:-}" ] && exit 0

say "4 de 4. Abriendo la app en el simulador"
udid=$(xcrun simctl list devices available -j | node -e '
const d = Object.entries(JSON.parse(require("fs").readFileSync(0, "utf8")).devices).filter(([r]) => r.includes("iOS")).flatMap(([, l]) => l).filter((x) => x.name.startsWith("iPhone"));
console.log((d.find((x) => x.state === "Booted") ?? d.findLast((x) => x.name === "iPhone 17") ?? d.at(-1))?.udid ?? "");')
[ -n "$udid" ] || die "no hay un iPhone de simulador." "En Xcode: Settings, Components, descarga iOS. Después vuelve a abrir este archivo."
xcrun simctl boot "$udid" 2>/dev/null
open -a Simulator
xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl install "$udid" "$app" && xcrun simctl launch "$udid" "$id" >/dev/null || die "la app no se pudo abrir en el simulador."
# -F: sin restaurar las ventanas de antes. Si Xcode abre el proyecto en dos ventanas, la segunda no puede cargar los
# paquetes ("already opened from another project or workspace") y falta CapApp-SPM.
open -F -b com.apple.dt.Xcode "$project"
say "Listo. La app está abierta en el simulador. En Xcode ya puedes tocar el triángulo."
