# KRL Playground

A robot cell in your browser for learning KRL, the language of KUKA industrial robots. Write programs the way you would on a teach pendant, run or step through them line by line, and watch a 6-axis arm pick parts from a conveyor with an overhead camera and place them precisely using a wrist camera.

![KRL Playground running the vision pick-and-place example](docs/images/simulator.png)

Everything runs in one HTML file with no server, no install and no account.

## Try it

- **Online:** once GitHub Pages is switched on (see [Publish on GitHub Pages](#publish-on-github-pages)), the simulator is at `https://<your-user>.github.io/krl-playground/`.
- **Offline:** download [`dist/index.html`](dist/index.html) and open it in a desktop or phone browser.

Pick an example from the Program tab and press **Start**, or **Step** to go one line at a time.

## What's inside

- **KRL interpreter:** `DEF`/`DEFFCT`, `.src` and `.dat` files, `PTP`/`LIN`/`CIRC` and relative motions, the geometric operator `:`, `IF`, `SWITCH`, `FOR`, `WHILE`, `REPEAT`, `LOOP`, `WAIT FOR`, `WAIT SEC`, subprograms with `IN`/`OUT` parameters, `SIGNAL`, `PULSE`, `BAS(…)`, timers and the usual system variables. Errors are shown on the line that caused them.
- **Teach pendant:** Start, Step, Stop and Reset keys, override slider, T1 and AUT modes, breakpoints, jogging in axis, world, base and tool coordinates, and **+ PTP**, **+ LIN** and **Touch up** to record positions into the `.dat` file.
- **Work cell:** conveyor with a photo-eye, a self-centring gripper, collision detection, a tray that is never quite where it was taught, an overhead camera and a wrist camera, with live camera views.
- **Five lessons:** motion basics, conveyor and gripper I/O, vision-guided pick and precision place, a colour-sorting exercise, and an empty program to teach your own.
- **Built-in language guide:** the Help tab contains the full [KRL reference](docs/KRL-reference.md).
- **Works on phones** in portrait and landscape.

## Documentation

| Document | Contents |
|---|---|
| [KRL reference](docs/KRL-reference.md) | How to write KRL: program files, data types, declarations, operators, every motion command, program flow, subprograms, system variables, built-in functions, error messages and a syntax summary |
| [The robot cell](docs/cell.md) | Layout, tools and bases, I/O map, cameras, placement scoring and the example programs |

## Develop

Requires Node.js 18 or later.

```sh
npm install        # three.js, esbuild and marked
npm run build      # writes dist/index.html
npm test           # headless tests, about 2 seconds
```

`npm test` checks the kinematics, the interpreter's behaviour and error messages, runs all four example programs to completion (example 03 must place every part within 0.5 mm), and parses and runs every code sample in `docs/KRL-reference.md`, so the reference can't drift from what the simulator accepts.

`npm run test:browser` additionally loads the built page in a headless browser with the network blocked, runs a program on desktop and phone screen sizes, and saves screenshots to `build/`. It needs Playwright: `npx playwright install chromium`.

### Project layout

```text
src/
  math.js       Frames, rotations, forward and inverse kinematics, motion profiles
  krl.js        KRL lexer, parser and interpreter
  robot.js      PTP, LIN and CIRC planning and execution
  cell.js       Conveyor, parts, gripper, tray, collisions, both cameras
  sim.js        Controller: system variables, built-in functions, jogging, timing
  programs.js   $config.dat and the example programs
  app.js        3D scene (three.js) and the pendant user interface
  index.html    Page layout and styles
docs/           KRL reference and cell description (the reference is also built into the Help tab)
test/           Headless test suite and optional browser smoke test
build.js        Bundles everything into dist/index.html
dist/           The built simulator, committed so it can be downloaded directly
```

The simulation is independent of the user interface: `sim.js` and everything it uses run in Node without a browser, which is how the tests work. `app.js` only draws the state and forwards button presses.

### How it works

- **Kinematics.** The arm uses a KR 6 R900-like geometry with a spherical wrist and a closed-form inverse kinematics that picks the solution closest to the current pose.
- **Interpreter.** Programs are parsed into a syntax tree and executed by an async interpreter. Every statement passes a gate that updates the program pointer and handles breakpoints, stepping and stopping. Motions return promises that resolve when the robot arrives, so `WAIT`, motion and I/O all run on the simulation clock.
- **Motion.** PTP uses synchronised trapezoidal joint profiles. LIN and CIRC interpolate position and orientation (quaternion slerp), are checked for reachability and wrist flips before the robot starts, then follow the path with inverse kinematics every frame.
- **Cameras.** The camera views are real renders of the scene. The vision functions compute their results from the true part and marker positions, then add measurement noise and, for the wrist camera, a small scale error, so a closed correction loop is needed for precise placement.

## Publish on GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and publishes the simulator on every push to `main`. Switch it on once:

1. Push this repository to GitHub.
2. Open **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.

The next push (or **Actions → Test and deploy → Run workflow**) publishes the site. To use your own domain, add it under **Settings → Pages → Custom domain** and create the DNS records GitHub shows.

## Ideas for contributions

- Approximated motion (`C_DIS`, `C_PTP`) with an advance run
- `INTERRUPT` and `TRIGGER`
- User-defined `STRUC` and `ENUM` types
- More cells: palletising, machine tending, welding seams
- Saving and sharing programs as files

## Disclaimer

KRL Playground is an independent learning tool. It is not affiliated with, endorsed by or connected to KUKA. KUKA is a trademark of its owner. The KRL dialect here is simplified and its behaviour differs from a real controller in places listed in the reference. Never use it to prepare programs for a real robot without checking them against the controller documentation and your cell's safety rules.

## License

[MIT](LICENSE)
