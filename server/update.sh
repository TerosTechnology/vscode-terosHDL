#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

VERSION=0.89.0
FILES=("vhdl_ls-x86_64-pc-windows-msvc" "vhdl_ls-x86_64-unknown-linux-musl" "vhdl_ls-aarch64-apple-darwin")
# sha256 of the release zips, in the same order as FILES
# from https://github.com/VHDL-LS/rust_hdl/releases/tag/v$VERSION
SHA256=(
  7150cada576292317f1d142dbc6fcfadd8ce1831ce329b91c94276013d54fefd
  20d911a91f08d4015fb85c319459402182eeafe4b1a772578c59f8442a7f52cd
  2dc53b9bdf02ba9100aed2eeb24db3fa0d17543eca55d6374afebadf6976acd2
)
OUTPUT_FOLDER=vhdl_ls/$VERSION

# Download and verify into a scratch directory so a failure leaves the
# current binaries untouched and no stray zip behind.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

for i in "${!FILES[@]}"
do
  FILE=${FILES[$i]}
  wget --no-verbose -O "$TMP/$FILE.zip" "https://github.com/VHDL-LS/rust_hdl/releases/download/v$VERSION/$FILE.zip"
  echo "${SHA256[$i]}  $TMP/$FILE.zip" | sha256sum -c -
  unzip -q "$TMP/$FILE.zip" -d "$TMP"
done

rm -rf vhdl_ls
mkdir -p "$OUTPUT_FOLDER"
for FILE in "${FILES[@]}"
do
  mv "$TMP/$FILE" "$OUTPUT_FOLDER"
done
