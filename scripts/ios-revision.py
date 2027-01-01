#!/usr/bin/env python3
"""Revisa la app de iOS ya compilada contra las reglas de Apple (docs/ios/REVISION-APPLE.md) y falla si algo no cumple.
   python3 scripts/ios-revision.py build/Build/Products/Debug-iphonesimulator/App.app"""
import os, plistlib, sys

app = sys.argv[1]
load = lambda p: plistlib.load(open(p, "rb"))
info = load(os.path.join(app, "Info.plist"))
bad = []

print("Versión:", info.get("CFBundleShortVersionString"), f"({info.get('CFBundleVersion')})", "| iOS mínimo:", info.get("MinimumOSVersion"), "| SDK:", info.get("DTSDKName"), "| familias:", info.get("UIDeviceFamily"))
if int(info["MinimumOSVersion"].split(".")[0]) < 13: bad.append("iOS mínimo menor que 13")
if float("".join(c for c in info.get("DTSDKName", "0") if c.isdigit() or c == ".") or 0) < 26: bad.append("no se compiló con el SDK de iOS 26")
if info.get("ITSAppUsesNonExemptEncryption") is not False: bad.append("falta ITSAppUsesNonExemptEncryption = false")
if info.get("NSAppTransportSecurity", {}).get("NSAllowsArbitraryLoads"): bad.append("permite conexiones sin cifrar")

print("Permisos:")
uses = {k: v for k, v in info.items() if k.endswith("UsageDescription")}
for k, v in sorted(uses.items()):
    print("  ", k, "=", v)
    if len(v) < 25: bad.append(f"{k} no explica para qué")
for k in ("NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSLocationWhenInUseUsageDescription", "NSHealthShareUsageDescription"):
    if k not in uses: bad.append(f"falta {k}")
if "NSUserTrackingUsageDescription" in uses: bad.append("pide rastreo entre apps y la ficha dice que no")
print("Segundo plano:", info.get("UIBackgroundModes"))

print("Privacidad:")
for root, _, files in os.walk(app):
    for f in files:
        if f != "PrivacyInfo.xcprivacy": continue
        d = load(os.path.join(root, f))
        rel = os.path.relpath(root, app)
        print("  ", rel, "| rastreo:", d.get("NSPrivacyTracking"), "| datos:", len(d.get("NSPrivacyCollectedDataTypes", [])), "| API:", [a["NSPrivacyAccessedAPIType"].replace("NSPrivacyAccessedAPICategory", "") for a in d.get("NSPrivacyAccessedAPITypes", [])])
        if d.get("NSPrivacyTracking"): bad.append(f"{rel} declara rastreo")
if not os.path.exists(os.path.join(app, "PrivacyInfo.xcprivacy")): bad.append("falta PrivacyInfo.xcprivacy de la app")

if bad:
    for b in bad: print("::error::Apple:", b)
    sys.exit(1)
print("Apple: todo lo que se puede revisar en la app compilada cumple")
