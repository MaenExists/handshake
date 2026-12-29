# HANDSHAKE

Eight arcade games played with bare hands in front of a webcam. Runs entirely on this laptop: no internet, no recording.

![The game menu, Night run, Swarm and Slither](docs/screens.png)

    ./start.sh            full screen
    ./start.sh --window   normal window

Needs Node 18+ and Brave, Chromium or Chrome. Starting takes about 15 seconds while the hand model loads.

## Exhibition checklist

- Close every other app, especially other browser windows. The hand model needs the graphics chip and memory to itself.
- Keep the laptop plugged in.
- Light the player from the front. A bright window behind them hurts tracking most. The side panel says "Too dark" when it is.
- Mark a spot on the floor about 1 metre from the camera.
- Do one full run on the day, in the room, with its lighting.

## How visitors use it

1. Raise an open hand and hold it. The screen connects to that hand and stays with it.
2. Point at a game and hold still, or pinch.
3. Each game teaches its gestures by having you do them, then starts.

Dropping the hand pauses the game. Walking away returns to the start screen.

| Game | Controls |
| --- | --- |
| Night run | Left and right to change lanes, lift to jump, drop to slide |
| Slice | Swipe with one finger |
| Swarm | Move to fly, pinch to fire a charged pulse |
| Mind reader | Rock, paper, scissors against a machine that learns |
| Rex | Lift or pinch to jump, drop to duck |
| Flap | Pinch to flap |
| Slither | Move to steer, pinch and hold to boost |
| Pong | Lift and drop. One player, or two with a hand each |

## Operator keys

| Key | Does |
| --- | --- |
| Esc | Back to the menu; from the menu, back to the start screen |
| M | Sound on or off |
| C | Next camera |
| F | Leave or enter full screen |
| Ctrl+Shift+Delete | Clear all leaderboards |
| Alt+F4 or Super+W | Quit |

## How it works (for questions at the stand)

- MediaPipe finds 21 points on the hand in 3D for each camera frame, in a background worker. At startup it times the GPU, and falls back to the CPU if that is quicker.
- Joint angles decide which fingers are straight. That gives the gestures, at any distance or tilt.
- A One Euro filter removes jitter when the hand is still and lag when it moves. Its velocity predicts where the hand is now, which hides most of the camera and model delay.
- The patch of air that controls the screen scales with hand size and follows the hand.
- Mind reader picks before you throw and shows a SHA-256 seal of its pick. Afterwards it reveals the text that produces that seal, so you can check it did not cheat. What it learns is kept between visitors.
- Everything in the side panel is live tracking data.

## Development

    npm test                                  unit tests, plus every game played by its autopilot
    http://localhost:4747/?sim                mouse as hand: move, click = pinch, right click = fist, 2 = two fingers, 3 = point

Scores and settings live in `.kiosk/`. Delete that folder for a clean start.
Add a game: copy one in `public/js/games/` and list it in `games/index.js`.

## Credits

- Hand tracking: [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) and its hand landmark model, by Google, Apache 2.0. Bundled in `public/vendor/mediapipe/`.
- Text: [Martian Mono](https://github.com/evilmartians/mono), SIL Open Font License. Bundled in `public/vendor/fonts/`.
