#!/usr/bin/env python3
"""Revisa el APK ya compilado contra las reglas de Google Play (docs/android/REVISION-GOOGLE.md) y falla si algo no cumple.
   python3 scripts/android-revision.py app-debug.apk      (usa aapt2 y zipalign de $ANDROID_HOME/build-tools)"""
import glob, os, re, struct, subprocess, sys, zipfile

apk = sys.argv[1]
tools = sorted(glob.glob(os.path.join(os.environ.get("ANDROID_HOME", ""), "build-tools", "*")), key=lambda p: [int(n) for n in re.findall(r"\d+", os.path.basename(p))])[-1]
run = lambda *a: subprocess.run(a, capture_output=True, text=True)
badging = run(f"{tools}/aapt2", "dump", "badging", apk).stdout
tree = run(f"{tools}/aapt2", "dump", "xmltree", "--file", "AndroidManifest.xml", apk).stdout
bad = []

TARGET_MIN = 36   # Google Play, desde el 31 de agosto de 2026
BILLING_MIN = 8
# Todo permiso nuevo se agrega aquí a propósito. Huella y credenciales los trae "Continuar con Google" (Credential Manager).
ALLOWED = set("""
android.permission.INTERNET android.permission.ACCESS_NETWORK_STATE android.permission.WAKE_LOCK android.permission.VIBRATE
android.permission.POST_NOTIFICATIONS android.permission.RECEIVE_BOOT_COMPLETED android.permission.SCHEDULE_EXACT_ALARM
android.permission.ACCESS_COARSE_LOCATION android.permission.ACCESS_FINE_LOCATION
android.permission.FOREGROUND_SERVICE android.permission.FOREGROUND_SERVICE_LOCATION
android.permission.health.READ_STEPS android.permission.health.READ_WEIGHT android.permission.health.READ_ACTIVE_CALORIES_BURNED
android.permission.USE_BIOMETRIC android.permission.USE_FINGERPRINT android.permission.USE_CREDENTIALS
com.android.vending.BILLING com.google.android.c2dm.permission.RECEIVE
app.bananaburn.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION
""".split())

perms = sorted(set(re.findall(r"uses-permission(?:-sdk-23)?: name='([^']+)'", badging)))
print("Permisos:"); [print("  ", p) for p in perms]
extra = [p for p in perms if p not in ALLOWED]
if not perms: bad.append("no se pudieron leer los permisos")
if extra: bad.append("permisos sin declarar: " + ", ".join(extra))

target = int((re.search(r"targetSdkVersion:'(\d+)'", badging) or [0, 0])[1])
print("API objetivo:", target)
if target < TARGET_MIN: bad.append(f"API objetivo {target}, se pide {TARGET_MIN}")

m = re.search(r'com\.google\.android\.play\.billingclient\.version".*?value[^=]*="?([\d.]+)', tree, re.S)
print("Google Play Billing:", m[1] if m else "no está")
if m and int(m[1].split(".")[0]) < BILLING_MIN: bad.append(f"Play Billing {m[1]}, se pide {BILLING_MIN} o más")

# Páginas de memoria de 16 KB: cada segmento de los .so de 64 bits alineado a 16384, y el .so alineado dentro del APK.
libs = 0
with zipfile.ZipFile(apk) as z:
    for n in z.namelist():
        if not re.match(r"lib/(arm64-v8a|x86_64)/.*\.so$", n): continue
        libs += 1
        d = z.read(n)
        off, size, count = struct.unpack_from("<Q", d, 32)[0], *struct.unpack_from("<HH", d, 54)
        aligns = [struct.unpack_from("<Q", d, off + i * size + 48)[0] for i in range(count) if struct.unpack_from("<I", d, off + i * size)[0] == 1]
        ok = min(aligns) >= 16384
        print(f"  {n}: {'ok' if ok else min(aligns)}")
        if not ok: bad.append(f"{n} no sirve con páginas de 16 KB")
print("Librerías nativas de 64 bits:", libs)
if libs:
    r = run(f"{tools}/zipalign", "-c", "-P", "16", "4", apk)
    print("zipalign 16 KB:", "ok" if r.returncode == 0 else "falla")
    if r.returncode: bad.append("el APK no está alineado a 16 KB")

if bad:
    for b in bad: print("::error::Google Play:", b)
    sys.exit(1)
print("Google Play: todo lo que se puede revisar en el APK cumple")
