# Copycat arm

A 3D robot arm that copies your hand. Move your hand left or right in front of the camera and the arm turns with it. Close your hand to grab a block, open it to let go, and try to stack all five. No camera? Tap and drag works too.

Built with Claude. The idea, the testing on a real camera and the feedback behind the second version are mine.

## Run it

```
npm install
npm run build
npm start
```

Then open http://localhost:8000. The camera only works on `localhost` or an `https` address.

`npm test` runs the tests. They need no browser: they solve 20,000 random arm positions, build full towers by themselves, and play random games for ten simulated minutes at a time to check that no motor ever breaks its limits and the arm never gets stuck. A pretend person with shaky hands and slow reactions (`tests/person.ts`) also plays 200 games by camera.

## How it works

| Step | File | What happens |
| --- | --- | --- |
| See the hand | `src/tracker.ts` | MediaPipe finds 21 points on the hand in each camera frame. The video never leaves the device. |
| Read the hand | `src/handmap.ts`, `src/pilot.ts` | The points become a direction, a height, a tilt, and open or closed. Distances are counted in palm sizes, so any hand works at any distance. |
| Smooth it | `src/filter.ts` | A One Euro filter: strong when the hand is still, light when it moves fast. |
| Plan | `src/robot.ts` | Picks the way there, climbs over anything taller than the gripper, and runs the pick, place and grab steps. |
| Solve the joints | `src/kinematics.ts` | Exact inverse kinematics: base angle from the target, shoulder and elbow from the law of cosines, wrist keeps the gripper vertical. |
| Move | `src/motion.ts` | Every motor has its own top speed and acceleration, and starts braking in time to stop on target. |
| Stack | `src/blocks.ts` | Blocks fall, stack, and tumble off when their centre of mass passes the edge. |
| Draw | `src/scene.ts` | Three.js. |

## What the first version got wrong

The hand used to control all three directions, with depth guessed from how big the palm looked. When I tried it with a real camera, it was hard to play. Two reasons: a flat screen doesn't show whether the gripper is too high or too far, and reaching down to the table took the hand out of the camera's view. Now the hand only picks a direction and opens or closes, and the arm works out the reach and the height.

## Files

- `index.html`, `js/`, `vendor/` are the finished page. Any static host can serve this folder as it is.
- `src/` the TypeScript source, `tests/` the tests
- `vendor/` Google's MediaPipe engine and hand model (Apache 2.0)
- `tools/pack-model.mjs` turns Google's `hand_landmarker.task` into the text files in `vendor/`, because some hosts refuse the original container

## Credits

[Three.js](https://threejs.org) (MIT), [MediaPipe](https://ai.google.dev/edge/mediapipe) (Apache 2.0). The smoothing filter is from Casiez, Roussel and Vogel, "1€ Filter" (2012).
