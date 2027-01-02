#!/bin/bash
# Doble clic en una Mac: prepara todo, compila y abre la app en el simulador y en Xcode.
bash "$(dirname "$0")/scripts/ios-mac.sh"
echo
read -r -p "Presiona Enter para cerrar esta ventana. "
