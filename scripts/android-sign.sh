#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
KEYSTORE_PATH="${ANDROID_KEYSTORE_PATH:-$ANDROID_DIR/nbudget-release.jks}"
PROPS_PATH="$ANDROID_DIR/keystore.properties"
KEY_ALIAS="${ANDROID_KEY_ALIAS:-nbudget}"
DNAME="${ANDROID_KEY_DNAME:-CN=N Budget, OU=Mobile, O=N Budget, L=Paris, C=FR}"

cmd="${1:-help}"

require_keytool() {
  if ! command -v keytool >/dev/null 2>&1; then
    echo "Erreur : 'keytool' est introuvable. Installez un JDK (Java 17 ou 21)." >&2
    exit 1
  fi
}

case "$cmd" in
  init)
    require_keytool
    if [ -f "$KEYSTORE_PATH" ]; then
      echo "Un keystore existe déjà : $KEYSTORE_PATH"
      echo "Supprimez-le manuellement ou définissez ANDROID_KEYSTORE_PATH si vous voulez en générer un autre."
      exit 1
    fi

    STORE_PASS="${ANDROID_KEYSTORE_PASSWORD:-}"
    if [ -z "$STORE_PASS" ]; then
      read -r -s -p "Mot de passe du keystore (min. 6 caractères) : " STORE_PASS
      echo
      read -r -s -p "Confirmer le mot de passe : " STORE_PASS_CONFIRM
      echo
      if [ "$STORE_PASS" != "$STORE_PASS_CONFIRM" ]; then
        echo "Les mots de passe ne correspondent pas." >&2
        exit 1
      fi
    fi

    if [ "${#STORE_PASS}" -lt 6 ]; then
      echo "Le mot de passe doit contenir au moins 6 caractères." >&2
      exit 1
    fi

    KEY_PASS="${ANDROID_KEY_PASSWORD:-$STORE_PASS}"

    keytool -genkeypair \
      -v \
      -keystore "$KEYSTORE_PATH" \
      -alias "$KEY_ALIAS" \
      -keyalg RSA \
      -keysize 2048 \
      -validity 10000 \
      -storepass "$STORE_PASS" \
      -keypass "$KEY_PASS" \
      -dname "$DNAME"

    cat > "$PROPS_PATH" <<EOF
storeFile=$(basename "$KEYSTORE_PATH")
storePassword=$STORE_PASS
keyAlias=$KEY_ALIAS
keyPassword=$KEY_PASS
EOF
    chmod 600 "$KEYSTORE_PATH" "$PROPS_PATH"

    echo ""
    echo "Keystore créé : $KEYSTORE_PATH"
    echo "Configuration écrite : $PROPS_PATH (ignorée par Git)"
    echo ""
    echo "--- Empreintes du certificat ---"
    keytool -list -v -keystore "$KEYSTORE_PATH" -alias "$KEY_ALIAS" -storepass "$STORE_PASS" | grep -E "SHA1:|SHA256:|Alias"
    echo ""
    echo "Pour la signature automatique sur GitHub Actions, encodez le keystore en Base64 :"
    echo "  base64 -w 0 \"$KEYSTORE_PATH\"   # (ou 'base64 -i \"$KEYSTORE_PATH\"' sur macOS)"
    ;;

  verify)
    APK_PATH="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
    AAB_PATH="$ANDROID_DIR/app/build/outputs/bundle/release/app-release.aab"

    if [ -f "$KEYSTORE_PATH" ]; then
      require_keytool
      echo "--- Keystore ($KEYSTORE_PATH) ---"
      if [ -n "${ANDROID_KEYSTORE_PASSWORD:-}" ]; then
        keytool -list -v -keystore "$KEYSTORE_PATH" -storepass "$ANDROID_KEYSTORE_PASSWORD" | grep -E "Alias|SHA1:|SHA256:|Valid"
      else
        keytool -list -keystore "$KEYSTORE_PATH"
      fi
    else
      echo "Aucun keystore local trouvé à : $KEYSTORE_PATH"
    fi

    if [ -f "$APK_PATH" ]; then
      echo ""
      echo "--- Vérification APK ($APK_PATH) ---"
      if command -v apksigner >/dev/null 2>&1; then
        apksigner verify --verbose --print-certs "$APK_PATH"
      elif command -v jarsigner >/dev/null 2>&1; then
        jarsigner -verify -verbose -certs "$APK_PATH" | tail -n 15
      else
        echo "apksigner/jarsigner introuvable pour vérifier l'APK."
      fi
    fi

    if [ -f "$AAB_PATH" ]; then
      echo ""
      echo "--- Vérification AAB ($AAB_PATH) ---"
      if command -v jarsigner >/dev/null 2>&1; then
        jarsigner -verify -verbose "$AAB_PATH" | tail -n 10
      else
        echo "jarsigner introuvable pour vérifier l'AAB."
      fi
    fi
    ;;

  *)
    echo "Usage : bash scripts/android-sign.sh [init|verify]"
    echo "  init    Génère android/nbudget-release.jks et android/keystore.properties"
    echo "  verify  Affiche les empreintes et vérifie les signatures APK/AAB générées"
    exit 1
    ;;
esac
