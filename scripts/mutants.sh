#!/usr/bin/env bash
# Mutation testing for the light client and the relay: each mutant below breaks one safety check
# (a comparison flipped, a check removed, a bound moved by one) in a temporary copy of the code,
# runs that package's `gno test`, and must make it fail. A mutant that survives is a check no
# test pins down.
#
# Usage: GNOROOT=/path/to/gno scripts/mutants.sh [FILTER]
#   GNO   the gno binary (default: $GNOROOT/bin/gno, else gno on PATH)
#   JOBS  mutants run in parallel (default 4)
#   FILTER  only run mutants whose line contains this text (e.g. relay.gno)
#
# Each mutant is one line: FILE ~~ OLD ~~ NEW, FILE relative to gno/; \n and \t in OLD and NEW
# stand for a newline and a tab. OLD must occur exactly once in FILE, so the list fails loudly
# instead of silently testing nothing when the code changes. Mutants with no observable effect are
# left out: e.g. sorting median()'s 11 timestamps in descending order still finds the median.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Tests run from temporary directories, so relative paths must be made absolute.
if [ -n "${GNOROOT:-}" ]; then GNOROOT="$(cd "$GNOROOT" && pwd)"; export GNOROOT; fi
case "${GNO:-}" in */*) GNO="$(cd "$(dirname "$GNO")" && pwd)/$(basename "$GNO")" ;; esac
if [ -z "${GNO:-}" ]; then
  if [ -n "${GNOROOT:-}" ] && [ -x "$GNOROOT/bin/gno" ]; then GNO="$GNOROOT/bin/gno"; else GNO=gno; fi
fi
JOBS="${JOBS:-4}"
FILTER="${1:-}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

MUTANTS="$WORK/mutants.txt"
cat > "$MUTANTS" <<'EOF'
p/btcspv/header.gno ~~ if len(raw) != HeaderSize { ~~ if len(raw) < HeaderSize {
p/btcspv/header.gno ~~ h.Time = binary.LittleEndian.Uint32(raw[68:72]) ~~ h.Time = binary.LittleEndian.Uint32(raw[64:68])
p/btcspv/header.gno ~~ h.Bits = binary.LittleEndian.Uint32(raw[72:76]) ~~ h.Bits = binary.LittleEndian.Uint32(raw[76:80])
p/btcspv/header.gno ~~ if target.IsZero() || target.Gt(p.PowLimit) { ~~ if target.Gt(p.PowLimit) {
p/btcspv/header.gno ~~ if target.IsZero() || target.Gt(p.PowLimit) { ~~ if target.IsZero() {
p/btcspv/header.gno ~~ if h.Hash.Uint().Gt(target) { ~~ if h.Hash.Uint().Lt(target) {
p/btcspv/header.gno ~~ if h.Hash.Uint().Gt(target) { ~~ if false {
p/btcspv/header.gno ~~ if len(b) != 32 { ~~ if len(b) < 32 {
p/btcspv/header.gno ~~ r[i] = h[31-i] ~~ r[i] = h[i]
p/btcspv/header.gno ~~ be[i] = h[31-i] ~~ be[i] = h[i]
p/btcspv/header.gno ~~ return Hash(sha256.Sum256(first[:])) ~~ return Hash(first)
p/btcspv/difficulty.gno ~~ if height%p.Interval == 0 { ~~ if height%p.Interval == 1 {
p/btcspv/difficulty.gno ~~ int64(headerTime) < int64(parentTime)-maxTimewarp ~~ int64(headerTime) <= int64(parentTime)-maxTimewarp
p/btcspv/difficulty.gno ~~ if p.BIP94 && int64(headerTime) < ~~ if int64(headerTime) <
p/btcspv/difficulty.gno ~~ if p.BIP94 && int64(headerTime) < int64(parentTime)-maxTimewarp { ~~ if false {
p/btcspv/difficulty.gno ~~ const maxTimewarp = 600 ~~ const maxTimewarp = 601
p/btcspv/difficulty.gno ~~ base = periodBits ~~ base = parentBits
p/btcspv/difficulty.gno ~~ return next, next, headerTime, nil ~~ return next, next, parentTime, nil
p/btcspv/difficulty.gno ~~ int64(headerTime) > int64(parentTime)+2*int64(p.TargetSpacing) ~~ int64(headerTime) >= int64(parentTime)+2*int64(p.TargetSpacing)
p/btcspv/difficulty.gno ~~ int64(headerTime) > int64(parentTime)+2*int64(p.TargetSpacing) ~~ int64(headerTime) > int64(parentTime)+3*int64(p.TargetSpacing)
p/btcspv/difficulty.gno ~~ if p.AllowMinDifficulty && int64 ~~ if int64
p/btcspv/difficulty.gno ~~ return p.PowLimitBits, periodBits, periodStart, nil ~~ return p.PowLimitBits, p.PowLimitBits, periodStart, nil
p/btcspv/difficulty.gno ~~ if word != 0 && bits&0x00800000 != 0 { ~~ if bits&0x00800000 != 0 {
p/btcspv/difficulty.gno ~~ if word != 0 && bits&0x00800000 != 0 { ~~ if false {
p/btcspv/difficulty.gno ~~ size > 34 || ~~ size > 35 ||
p/btcspv/difficulty.gno ~~ (word > 0xff && size > 33) ~~ (word > 0xff && size > 34)
p/btcspv/difficulty.gno ~~ (word > 0xffff && size > 32) ~~ (word > 0xffff && size > 33)
p/btcspv/difficulty.gno ~~ t.SetUint64(word >> (8 * (3 - size))) ~~ t.SetUint64(word >> (7 * (3 - size)))
p/btcspv/difficulty.gno ~~ if compact&0x00800000 != 0 { ~~ if compact&0x00400000 != 0 {
p/btcspv/difficulty.gno ~~ size++ ~~ size += 0
p/btcspv/difficulty.gno ~~ denom := new(u256.Uint).Add(t, u256.One()) ~~ denom := t.Clone()
p/btcspv/difficulty.gno ~~ return w.Add(w, u256.One()) ~~ return w
p/btcspv/difficulty.gno ~~ if span < min { ~~ if span > min {
p/btcspv/difficulty.gno ~~ span = min ~~ span = span
p/btcspv/difficulty.gno ~~ span = max ~~ span = span
p/btcspv/difficulty.gno ~~ min := int64(p.TargetTimespan / 4) ~~ min := int64(p.TargetTimespan / 2)
p/btcspv/difficulty.gno ~~ max := int64(p.TargetTimespan) * 4 ~~ max := int64(p.TargetTimespan) * 3
p/btcspv/difficulty.gno ~~ if t.Gt(p.PowLimit) { ~~ if false {
p/btcspv/difficulty.gno ~~ t.Div(t, u256.NewUint(uint64(p.TargetTimespan))) ~~ t.Div(t, u256.NewUint(uint64(p.TargetTimespan+1)))
p/btcspv/difficulty.gno ~~ span := int64(lastTime) - int64(firstTime) ~~ span := int64(lastTime) - int64(firstTime) + 1
p/btcspv/merkle.gno ~~ if len(siblings) > 32 { ~~ if len(siblings) > 33 {
p/btcspv/merkle.gno ~~ if len(siblings) > 32 { ~~ if len(siblings) > 31 {
p/btcspv/merkle.gno ~~ index>>uint(len(siblings)) != 0 ~~ index>>uint(len(siblings)+1) != 0
p/btcspv/merkle.gno ~~ if len(siblings) < 32 && index>>uint(len(siblings)) != 0 { ~~ if false {
p/btcspv/merkle.gno ~~ if index&1 == 0 { ~~ if index&1 == 1 {
p/btcspv/merkle.gno ~~ if s == cur { ~~ if false {
p/btcspv/merkle.gno ~~ \t\tindex >>= 1\n ~~ \n
p/btcspv/merkle.gno ~~ return cur == root ~~ return true
p/btcspv/tx.gno ~~ if len(raw) > maxTxSize { ~~ if len(raw) >= maxTxSize {
p/btcspv/tx.gno ~~ if len(raw) > maxTxSize { ~~ if false {
p/btcspv/tx.gno ~~ if n < 0 || r.pos+n > len(r.b) { ~~ if n < 0 || r.pos+n >= len(r.b) {
p/btcspv/tx.gno ~~ if r.err == nil && v > uint64(len(r.b)-r.pos) { ~~ if false {
p/btcspv/tx.gno ~~ raw[4] == 0x00 && raw[5] == 0x01 ~~ raw[4] == 0x00
p/btcspv/tx.gno ~~ if r.err == nil && tx.Inputs == 0 { ~~ if false {
p/btcspv/tx.gno ~~ if r.err == nil && n == 0 { ~~ if false {
p/btcspv/tx.gno ~~ i == 0 && tx.Inputs == 1 && prev != nil ~~ i == 0 && prev != nil
p/btcspv/tx.gno ~~ b[34] == 0xff && b[35] == 0xff ~~ b[34] == 0xff
p/btcspv/tx.gno ~~ for i := 0; i < 32; i++ { ~~ for i := 0; i < 31; i++ {
p/btcspv/tx.gno ~~ for j := 0; j < items && r.err == nil; j++ { ~~ for j := 0; j < items-1 && r.err == nil; j++ {
p/btcspv/tx.gno ~~ if r.pos != len(raw) { ~~ if false {
p/btcspv/tx.gno ~~ raw[len(raw)-4:]... ~~ raw[len(raw)-5:len(raw)-1]...
p/btcspv/tx.gno ~~ if len(stripped) == 64 { ~~ if len(stripped) == 65 {
p/btcspv/tx.gno ~~ total += o.Value ~~ total = o.Value
p/btcspv/tx.gno ~~ if string(o.Script) == string(script) { ~~ if len(o.Script) == len(script) {
p/btcspv/address.gno ~~ if addr != strings.ToLower(addr) && addr != strings.ToUpper(addr) { ~~ if false {
p/btcspv/address.gno ~~ if hrp != p.Bech32HRP { ~~ if hrp != p.Bech32HRP && false {
p/btcspv/address.gno ~~ } else if version != bech32.VersionM { ~~ } else if false {
p/btcspv/address.gno ~~ op = 0x50 + witVer ~~ op = 0x51 + witVer
r/btcrelay/relay.gno ~~ len(raw) == 0 || len(raw)%btcspv.HeaderSize != 0 ~~ len(raw) == 0
r/btcrelay/relay.gno ~~ if n > maxBatch { ~~ if n > maxBatch+1 {
r/btcrelay/relay.gno ~~ if n > maxBatch { ~~ if n >= maxBatch {
r/btcrelay/relay.gno ~~ if parentHeight < lowest || parentHeight > tipHeight { ~~ if parentHeight < lowest {
r/btcrelay/relay.gno ~~ if parentHeight < lowest || parentHeight > tipHeight { ~~ if parentHeight <= lowest || parentHeight > tipHeight {
r/btcrelay/relay.gno ~~ parentHeight < lowest+medianSpan-1 ~~ parentHeight < lowest+medianSpan-2
r/btcrelay/relay.gno ~~ if lowest != checkpointHeight && parentHeight < lowest+medianSpan-1 { ~~ if false {
r/btcrelay/relay.gno ~~ if lowest != checkpointHeight && ~~ if
r/btcrelay/relay.gno ~~ if string(h.Hash[:]) != stored.Hash { ~~ if string(h.Hash[:]) != stored.Hash && false {
r/btcrelay/relay.gno ~~ if err == ErrBrokenLink && len(branch) == 0 { ~~ if err == ErrBrokenLink && len(branch) == 1 {
r/btcrelay/relay.gno ~~ if !newTip.heavierThan(tip) { ~~ if false {
r/btcrelay/relay.gno ~~ if string(h.PrevHash[:]) != parent.Hash { ~~ if false {
r/btcrelay/relay.gno ~~ if h.Bits != want { ~~ if h.Bits != want && false {
r/btcrelay/relay.gno ~~ if err := btcspv.CheckProofOfWork(h, params); err != nil {\n\t\treturn nil, err ~~ if err := btcspv.CheckProofOfWork(h, params); false {\n\t\treturn nil, err
r/btcrelay/relay.gno ~~ if int64(h.Time) > now+maxFutureDrift { ~~ if int64(h.Time) >= now+maxFutureDrift {
r/btcrelay/relay.gno ~~ if h.Time <= median(times) { ~~ if h.Time < median(times) {
r/btcrelay/relay.gno ~~ e.W1, c = bits.Add64(parent.W1, w[1], c) ~~ e.W1, c = bits.Add64(parent.W1, w[1], 0)
r/btcrelay/relay.gno ~~ return s[len(s)/2] ~~ return s[len(s)/2+1]
r/btcrelay/relay.gno ~~ j > 0 && s[j] < s[j-1] ~~ j > 1 && s[j] < s[j-1]
r/btcrelay/relay.gno ~~ if tipHeight-lowest < keepWindow+pruneSlack { ~~ if tipHeight-lowest <= keepWindow+pruneSlack {
r/btcrelay/relay.gno ~~ for tipHeight-lowest >= keepWindow { ~~ for tipHeight-lowest > keepWindow {
r/btcrelay/relay.gno ~~ return e.W3 > o.W3 ~~ return e.W3 < o.W3
r/btcrelay/relay.gno ~~ return e.W0 > o.W0 ~~ return e.W0 >= o.W0
r/btcrelay/relay.gno ~~ return tipHeight - height + 1 ~~ return tipHeight - height + 2
r/btcrelay/relay.gno ~~ if minConf == 0 || height < lowest ~~ if height < lowest
r/btcrelay/relay.gno ~~ confirmationsAt(height) < minConf ~~ confirmationsAt(height) <= minConf
r/btcrelay/relay.gno ~~ if err != nil || len(proofHex)%64 != 0 { ~~ if err != nil {
r/btcrelay/relay.gno ~~ if height < lowest || height > tipHeight {\n\t\treturn 0 ~~ if height > tipHeight {\n\t\treturn 0
r/btcrelay/relay.gno ~~ if err != nil || get(height).Hash != string(h[:]) { ~~ if err != nil || (get(height).Hash != string(h[:]) && false) {
r/btcrelay/relay.gno ~~ if !VerifyTx(txid, height, proofHex, index, minConf) { ~~ if false {
EOF

# Apply mutant N to a fresh copy of gno/ and run the package's tests; print one result line.
run_mutant() {
  local n="$1" line file old new pkg dir
  line="$(sed -n "${n}p" "$MUTANTS")"
  file="${line%% ~~ *}"
  dir="$WORK/m$n"
  mkdir -p "$dir/p" "$dir/r"
  cp "$ROOT/gno/gnowork.toml" "$dir/"
  cp -R "$ROOT/gno/p/btcspv" "$dir/p/"
  cp -R "$ROOT/gno/r/btcrelay" "$dir/r/"
  if ! python3 -I - "$dir/$file" "$line" <<'PY'
import sys
path, line = sys.argv[1], sys.argv[2]
_, old, new = (s.replace("\\n", "\n").replace("\\t", "\t") for s in line.split(" ~~ "))
src = open(path).read()
if src.count(old) != 1:
    sys.exit(f"OLD occurs {src.count(old)} times")
open(path, "w").write(src.replace(old, new))
PY
  then
    printf 'BROKEN    #%-3s %s\n' "$n" "$line"
    rm -rf "$dir"
    return
  fi
  pkg="./$(dirname "$file")"
  # Parallel jobs share gno's module cache and its lock: a run that only lost that race
  # ("modcache already locked") says nothing about the mutant, so run it again.
  for try in 1 2 3 4 5 6; do
    (cd "$dir" && "$GNO" test -failfast -timeout 300s "$pkg" >"$dir.log" 2>&1)
    status=$?
    grep -q 'modcache already locked' "$dir.log" || break
    sleep "$try"
  done
  if grep -q 'modcache already locked' "$dir.log"; then
    printf 'LOCKED    #%-3s %s\n' "$n" "$line"
  elif [ "$status" -eq 0 ]; then
    printf 'SURVIVED  #%-3s %s\n' "$n" "$line"
    tail -5 "$dir.log" | sed "s/^/  #$n | /" >&2
  # gno reports a mutant that doesn't compile as "file.gno:L:C: ... (code=gnoTypeCheckError)".
  elif grep -qE '[1-9][0-9]* build errors|^[^ ]+\.gno:[0-9]+:[0-9]+: .*\(code=gno[A-Za-z]*Error\)$' "$dir.log"; then
    # A mutant that does not compile proves nothing about the tests. Show why, so CI says so.
    printf 'NOBUILD   #%-3s %s\n' "$n" "$line"
    grep -vE '^\s*$' "$dir.log" | head -20 | sed "s/^/  #$n | /" >&2
  else
    printf 'killed    #%-3s %s\n' "$n" "$line"
  fi
  rm -rf "$dir"
}
export -f run_mutant
export MUTANTS WORK ROOT GNO

# The unmutated code must pass, or every mutant would look killed.
for pkg in ./p/btcspv ./r/btcrelay; do
  if ! (cd "$ROOT/gno" && "$GNO" test "$pkg" >/dev/null 2>&1); then
    echo "baseline: $pkg fails without mutations; fix it first" >&2
    exit 2
  fi
done

total=$(wc -l <"$MUTANTS" | tr -d ' ')
seq 1 "$total" | while read -r n; do
  if [ -z "$FILTER" ] || sed -n "${n}p" "$MUTANTS" | grep -qF -- "$FILTER"; then echo "$n"; fi
done | xargs -P "$JOBS" -I{} bash -c 'run_mutant {}' | sort -k2 -t'#' -n >"$WORK/results.txt"
cat "$WORK/results.txt"

ran=$(wc -l <"$WORK/results.txt" | tr -d ' ')
killed=$(grep -c '^killed' "$WORK/results.txt")
broken=$(grep -c '^BROKEN' "$WORK/results.txt")
echo "$ran mutants, $killed killed"
if [ "$killed" -ne "$ran" ]; then
  [ "$broken" -gt 0 ] && echo "$broken mutants no longer apply: update their OLD text" >&2
  nobuild=$(grep -c '^NOBUILD' "$WORK/results.txt")
  [ "$nobuild" -gt 0 ] && echo "$nobuild mutants do not compile: make them valid code" >&2
  locked=$(grep -c '^LOCKED' "$WORK/results.txt")
  [ "$locked" -gt 0 ] && echo "$locked mutants never got gno's module cache lock: try fewer JOBS" >&2
  exit 1
fi
