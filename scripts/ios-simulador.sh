#!/usr/bin/env bash
# Abre la app compilada en un iPhone de simulador y guarda capturas (para CI o una Mac).
# Uso: scripts/ios-simulador.sh <App.app> <carpeta de capturas> ["iPhone 17"]
# Falla si la app se cierra sola en el primer minuto o si le falta un permiso o el manifiesto de privacidad.
set -euo pipefail
app="$1"; out="$2"; want="${3:-iPhone}"
id="app.bananaburn"
mkdir -p "$out"

for f in PrivacyInfo.xcprivacy es.lproj/InfoPlist.strings en.lproj/InfoPlist.strings; do
  [ -f "$app/$f" ] || { echo "::error::Falta $f dentro de la app"; exit 1; }
done
plutil -extract NSCameraUsageDescription raw "$app/Info.plist"

udid=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
want=sys.argv[1]
ds=[d for r,l in json.load(sys.stdin)["devices"].items() if "iOS" in r for d in l]
m=[d for d in ds if d["name"]==want] or [d for d in ds if d["name"].startswith("iPhone")]
print(m[-1]["udid"])' "$want")
xcrun simctl boot "$udid" 2>/dev/null || true
xcrun simctl bootstatus "$udid" -b
xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl install "$udid" "$app"
# Captura pequeña también en el registro (base64): se puede ver sin bajar el artefacto.
shot() {
  xcrun simctl io "$udid" screenshot "$out/$1.png"
  sips -Z 700 -s format jpeg -s formatOptions 55 "$out/$1.png" --out "$out/$1.jpg" >/dev/null
  echo "::group::captura $1"; echo "BASE64 $1 $(base64 < "$out/$1.jpg" | tr -d '\n')"; echo "::endgroup::"
}
# Por qué se cerró: el informe de cierre de macOS y lo último que dijo la app.
why() {
  echo "::error::La app se cerró sola ($1)"
  sleep 8
  find "$HOME/Library/Logs/DiagnosticReports" -name '*.ips' -mmin -15 -print 2>/dev/null | while read -r f; do echo "== $f"; head -c 12000 "$f"; echo; cp "$f" "$out/"; done
  # La abre otra vez con el depurador: el punto exacto del cierre.
  dbg=$(xcrun simctl launch --wait-for-debugger --terminate-running-process "$udid" "$id" | awk '{print $NF}')
  ( sleep 100; pkill -x lldb ) & killer=$!
  xcrun lldb -b -p "$dbg" -o "process handle SIGUSR1 -s false" -o continue -k "thread info" -k "bt 40" -k "quit 1" 2>&1 | tail -90 || true
  kill "$killer" 2>/dev/null || true
  xcrun simctl spawn "$udid" log show --last 3m --style compact --predicate 'process == "App"' 2>/dev/null | tail -80 || true
  exit 1
}

launched=$(xcrun simctl launch "$udid" "$id" -AppleLanguages "(es)")
echo "Abierta: $launched"
pid=${launched##*: }
alive() { ps -p "$pid" >/dev/null 2>&1; }
sleep 4;  shot 1-arranque; alive || why "a los 4 s"
sleep 16; shot 2-cargada;  alive || why "a los 20 s"
sleep 20; alive || why "a los 40 s"
shot 3-estable
echo "La app sigue abierta después de 40 s en $(xcrun simctl list devices | grep "$udid" | head -1)"
