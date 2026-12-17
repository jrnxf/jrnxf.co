#!/bin/sh
# Records one clip (default: every tape) from its .tape and encodes it into src/clips/, 1920 wide.
# Run from the repo root. Needs vhs and ffmpeg on PATH, plus the program the tape shows. Without vhs installed,
# put it on PATH for one run with: nix shell nixpkgs#vhs
#
#   demos/render.sh thokr
#   demos/render.sh drip path/to/demo.mp4    (drip: no tape, real cards filmed at the notch, see below)
#   demos/render.sh unehaus path/to/frames    (une.haus: frames from demos/unehaus.ts, a signed-in browser)
set -e

# H.264 at CRF 26 (30 for drip, whose wallpaper grain is costly: its card text looks the same as at CRF 26), one key frame for the
# whole loop, no audio, fast start. AV1 at CRF 36 came out larger than this for drip, so the clips stay H.264.
encode() { # <in> <out> <crf> [filter]
  ffmpeg -y -loglevel error -i "$1" ${4:+-vf "$4"} -c:v libx264 -preset veryslow -crf "$3" \
    -x264-params keyint=900:min-keyint=900 -pix_fmt yuv420p -an -movflags +faststart "$2"
}

if [ "$1" = drip ]; then
  # the take is drip's scripts/record-demo.sh on a 2x Mac with the notch, changed to film a 720x405-point
  # region (region_width and region_height) and to keep that whole region in demo.mp4, not the trim to the
  # cards. So the clip is 1440x810: a 1920-wide cut would make the cards smaller on the monitor, not sharper.
  encode "${2:?the drip demo.mp4}" src/clips/drip.mp4 30 "fps=30"
  exit
fi

if [ "$1" = unehaus ]; then
  # the frames come at an uneven rate, so each is held until the next one's time, then sampled at 30 fps. The
  # clip ends 3.5 s after the answer is in.
  frames="${2:?the frames folder from demos/unehaus.ts}"
  bun -e '
    const [dir] = process.argv.slice(1);
    const f = JSON.parse(await Bun.file(dir + "/frames.json").text());
    const list = f.map((x, i) => `file ${x.f}\nduration ${((f[i + 1]?.t ?? x.t + 1 / 30) - x.t).toFixed(4)}\n`);
    await Bun.write(dir + "/list.txt", "ffconcat version 1.0\n" + list.join("") + `file ${f.at(-1).f}\n`);
  ' "$frames"
  ffmpeg -y -loglevel error -f concat -safe 0 -i "$frames/list.txt" -fps_mode cfr -r 30 -t 16.5 \
    -c:v libx264 -crf 12 -preset fast -pix_fmt yuv420p "$frames/raw.mp4"
  encode "$frames/raw.mp4" src/clips/unehaus.mp4 26
  exit
fi

for name in ${@:-thokr fsrx gh-eco}; do
  vhs "demos/$name.tape"
  encode "demos/$name.raw.mp4" "src/clips/$name.mp4" 26
  rm "demos/$name.raw.mp4"
done
