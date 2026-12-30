# avatarz in NERV

Copied from https://github.com/payner35/avatarz (MIT, see LICENSE) on 30 December 2026. It draws the interviewers' living faces.

Left out, because NERV does not use it: the entry file `src/index.ts` (one head per sound; `src/avatar/stage.ts` does its work for a
table of three), the VRM, GLB and sprite faces, the webcam tracker, the recorder, and the 101 MB lip model `wav2arkit`. On a laptop
without a graphics card that model dropped half of its work and held the voice back by 0.8 seconds. HeadAudio, avatarz's other lip
reader, needs 14 kB and holds the voice back by 0.12 seconds.

Changed, each marked with `NERV:` in `src/render/splat.ts` and `src/life/mouth.ts`: several heads at once, no style attribute (our page policy refuses it),
the picture in a narrow seat, fewer pictures of those who sit still, less detail on a slow device, the head kept
in place when the seat changes size, lips that press together more softly, lips that hold still at
any number of pictures a second and rest between words, no swallowing, and graphics memory
that is given back when the interview is left.

## The three heads

`public/assets/heads/*.zip` were made from the three portraits on the front page with LAM (github.com/aigc3d/LAM). **They are for the
free demonstration only.** LAM's model is published for non-commercial use, and so is FLAME, the face model inside it. Before the first
student pays, replace them: with heads that may be used commercially, or with a paid service such as Simli.

How they were made, for whoever makes the next ones: the coloured lamps of the front page were taken out of the portraits first. LAM
was trained with a version of `diffusers` that applies the query and key norms in its joint attention. Version 0.30 leaves them out
without a word, and the head comes out as a cloud of dots. Everything ran on this machine.
