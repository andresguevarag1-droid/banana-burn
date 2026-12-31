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
pid=$(xcrun simctl launch "$udid" "$id" -AppleLanguages "(es)" | awk '{print $2}')
sleep 4;  xcrun simctl io "$udid" screenshot "$out/1-arranque.png"
sleep 16; xcrun simctl io "$udid" screenshot "$out/2-cargada.png"
sleep 20
kill -0 "$pid" 2>/dev/null || { echo "::error::La app se cerró sola"; exit 1; }
xcrun simctl io "$udid" screenshot "$out/3-estable.png"
echo "La app sigue abierta después de 40 s en $(xcrun simctl list devices | grep "$udid" | head -1)"
