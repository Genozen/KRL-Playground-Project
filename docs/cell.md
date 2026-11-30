# The robot cell

Everything a program can use in the simulated cell. Coordinates are in millimetres in the world frame, whose origin is the robot foot. X points away from the robot towards the conveyor end, Z points up.

![The cell running example 03](images/simulator.png)

## Layout

| Item | Where | Notes |
|---|---|---|
| Robot | Origin | 6-axis arm with KR 6 R900-like geometry. Home `XHOME = {A1 0, A2 -90, A3 90, A4 0, A5 0, A6 0}` |
| Table | Z 0 | X -450…1400, Y -800…800 |
| Conveyor | Along X at Y -450, belt top Z 80 | Parts travel towards -X and stop at an end stop near X 344 |
| Photo-eye | X 440 across the belt | `$IN[1]` is TRUE while a part blocks the beam |
| Overhead camera | (450, -450, 850), looking down | Sees the pick zone at the end of the conveyor |
| Tray | Nominally (480, 400), top Z 20 | 2 × 3 slots, 70 mm apart, each with a printed marker. Every new tray is shifted by up to ±12 mm and ±5° |
| Reject area | Yellow outline near X -75, Y -480 | Used by example 04 |

Parts are 40 mm cubes in four colours (red, green, blue, yellow). With **Random part & tray positions** on (the default), parts arrive up to ±35 mm off the belt centre and rotated by up to ±45°.

## Tools and bases

| Name | Value | Meaning |
|---|---|---|
| `TOOL_DATA[1]` | `{X 0, Y 0, Z 160}` | Gripper: TCP centred between the fingertips |
| `TOOL_DATA[2]` | `{X 60, Y 0, Z 90}` | Wrist camera: optical centre, Z = viewing direction |
| `BASE_DATA[1]` | `{X 450, Y -450, Z 80}` | Conveyor pick zone, on the belt surface |
| `BASE_DATA[2]` | `{X 480, Y 400, Z 20}` | Nominal tray position, top surface |

Slot centres in `BASE_DATA[2]`: slot 1 (-35, -70), 2 (35, -70), 3 (-35, 0), 4 (35, 0), 5 (-35, 70), 6 (35, 70).

## Inputs and outputs

| Signal | Name | Meaning |
|---|---|---|
| `$IN[1]` | `DI_PART_AT_EYE` | Part at the photo-eye |
| `$IN[2]` | `DI_GRIP_PART` | Gripper closed and holding a part |
| `$IN[3]` | `DI_GRIP_OPEN` | Gripper fully open |
| `$IN[4]` | `DI_TRAY_READY` | Tray present and clamped |
| `$OUT[1]` | `DO_CONVEYOR` | TRUE runs the conveyor |
| `$OUT[2]` | `DO_GRIP_CLOSE` | TRUE closes the gripper, FALSE opens it |
| `$OUT[4]` | `DO_TRAY_CHANGE` | Rising edge swaps the tray for an empty one |

## Cameras

- `OVH_SNAP()` returns TRUE when it finds a part and sets `VIS_PART` (the grip frame in `BASE_DATA[1]`, tool Z pointing down), `VIS_COLOR`, `VIS_COUNT` and `VIS_SCORE`. It fails while the belt moves or when the robot blocks the view.
- `EOE_SNAP()` returns TRUE when it sees a free slot marker and sets `VIS_MARK` (the marker frame relative to the camera tool) and `VIS_MARK_ID`. Its measurement has a small scale error, so correct in a loop with `LIN_REL corr #TOOL`. Then `$POS_ACT : VIS_MARK` gives the marker frame in the active base.

Details and examples are in the [KRL reference](KRL-reference.md#built-in-functions).

## Placement scoring

When a part is released over the tray, the **Cell & I/O** tab records its offset from the nearest slot centre:

| Rating | Position error | Rotation error |
|---|---|---|
| Precise | ≤ 0.5 mm | ≤ 0.5° |
| OK | ≤ 2 mm | ≤ 2° |
| Poor | larger | larger |
| Missed | more than 25 mm from any slot | – |

## Example programs

1. **Motion basics:** PTP, LIN, CIRC and relative moves.
2. **Conveyor and gripper I/O:** fixed taught points. Loading it turns random positions off; turn them on again to see why vision is needed.
3. **Vision pick and precision place:** overhead pick, then wrist-camera alignment on each slot marker, tray exchange after six parts.
4. **Exercise, sort by colour:** red and blue into the tray, others to the reject area, using `SWITCH`.
5. **Empty program** for teaching your own points.
