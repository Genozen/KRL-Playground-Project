# KRL reference for the KRL Playground

KRL (KUKA Robot Language) is the language KUKA robot controllers run. This page describes the part of KRL the simulator understands: how a program is laid out, how to write statements, and every command, variable and function that is available.

Real controllers support much more than this. Where the simulator behaves differently from a real controller, the text says so. Units are always millimetres and degrees, except speeds of the form `$VEL.CP`, which are in metres per second.

## Contents

1. [Cheat sheet](#cheat-sheet)
2. [Program files](#program-files)
3. [Writing a line of KRL](#writing-a-line-of-krl)
4. [Data types and values](#data-types-and-values)
5. [Declaring variables](#declaring-variables)
6. [Expressions and operators](#expressions-and-operators)
7. [Motion commands](#motion-commands)
8. [Positions, tools and bases](#positions-tools-and-bases)
9. [Program flow](#program-flow)
10. [Waiting](#waiting)
11. [Subprograms and functions](#subprograms-and-functions)
12. [Inputs and outputs](#inputs-and-outputs)
13. [System variables](#system-variables)
14. [Built-in functions](#built-in-functions)
15. [Cell variables in $config.dat](#cell-variables-in-configdat)
16. [Common patterns](#common-patterns)
17. [Error messages](#error-messages)
18. [Not supported](#not-supported)
19. [Syntax summary](#syntax-summary)

## Cheat sheet

```krl
DEF demo()                          ; main program, same name as the file
  DECL INT i                        ; declarations first
  DECL FRAME above
  BAS(#INITMOV,0)                   ; default speeds
  BAS(#TOOL,1)                      ; $TOOL = TOOL_DATA[1]
  BAS(#BASE,0)                      ; $BASE = world
  PTP XHOME                         ; joint move, fastest
  $VEL.CP = 0.3                     ; path speed 0.3 m/s
  above = $NULLFRAME
  above.Z = -100                    ; 100 mm along tool -Z = "up" when C = 180
  FOR i = 1 TO 3
    PTP {X 500, Y 0, Z 300, A 0, B 0, C 180} : above
    LIN {X 500, Y 0, Z 300, A 0, B 0, C 180}   ; straight line
    $OUT[2] = TRUE                  ; close gripper
    WAIT SEC 0.3
    LIN_REL {Z 100}                 ; 100 mm up in the base frame
    $OUT[2] = FALSE
    WAIT FOR $IN[3]                 ; gripper open
  ENDFOR
  PTP XHOME
END
```

| You want to | Write |
|---|---|
| Move fast, path doesn't matter | `PTP P1` |
| Move in a straight line | `LIN P1` |
| Move along an arc | `CIRC AUX_PT, END_PT` |
| Move relative to where you are | `LIN_REL {Z 50}` or `LIN_REL {X 10} #TOOL` |
| Move above a point | `LIN P1 : {Z -100}` (tool pointing down) |
| Move one axis | `PTP {A1 45}` |
| Set the path speed | `$VEL.CP = 0.5` (m/s) |
| Set PTP speed | `BAS(#VEL_PTP, 50)` (% of maximum) |
| Choose tool and base | `BAS(#TOOL,1)` and `BAS(#BASE,2)` |
| Switch an output | `$OUT[1] = TRUE` |
| Wait for an input | `WAIT FOR $IN[1]` |
| Wait a time | `WAIT SEC 0.5` |
| Show a message | `MsgNotify("Part %1 done", n)` |
| Stop until Start is pressed | `HALT` |

## Program files

A program is a pair of files with the same name, plus a configuration file shared by every program.

| File | Holds | Editable |
|---|---|---|
| `name.src` | The code: one or more `DEF … END` blocks | Yes |
| `name.dat` | Data for that program, mostly taught positions | Yes |
| `$config.dat` | Cell settings: tools, bases, signal names, vision results | Read-only |

### The .src file

```krl
&ACCESS RVP
DEF pick_demo()
  ; main program: runs when you press Start
  pick()
  PTP XHOME
END

DEF pick()
  ; local subprogram: can only be called from this file
  PTP P1
END
```

- The **first** `DEF` in the file is the main program. It must have no parameters.
- Further `DEF` and `DEFFCT` blocks in the same file are local subprograms and functions. They can be called from any routine in the file, in any order.
- Lines starting with `&` (such as `&ACCESS RVP`) are controller metadata. The simulator ignores them.
- Nothing except comments and blank lines may appear outside a `DEF … END` block.

### The .dat file

```krl
DEFDAT pick_demo
DECL E6POS P1={X 500.0,Y 0.0,Z 300.0,A 0.0,B 0.0,C 180.0}
DECL E6POS P2={X 600.0,Y 0.0,Z 300.0,A 0.0,B 0.0,C 180.0}
DECL INT COUNT=0
ENDDAT
```

- Only declarations, assignments and `SIGNAL` lines are allowed between `DEFDAT` and `ENDDAT`.
- Everything declared here is visible in every routine of the matching .src file.
- In the simulator, .dat values are re-read on every Start. On a real controller, values written by the program to a .dat variable are kept permanently.
- **+ PTP**, **+ LIN** and **Touch up** in the Program tab write positions into this file for you.

### $config.dat

Describes the cell. Its names (`TOOL_DATA`, `BASE_DATA`, `XHOME`, the signal names and the `VIS_…` vision results) can be used in every program. See [Cell variables in $config.dat](#cell-variables-in-configdat).

## Writing a line of KRL

- **One statement per line.** There is no `;` at the end of a statement: `;` starts a comment.
- **Comments** run from `;` to the end of the line. `;FOLD` and `;ENDFOLD` lines are plain comments here; on a pendant they fold lines together.
- **Upper and lower case are the same.** `ptp p1`, `PTP P1` and `Ptp P1` are identical. The convention is keywords in capitals.
- **Names** start with a letter, `_` or `$` and continue with letters, digits, `_` or `$`. Names starting with `$` are reserved for system variables. Real controllers allow at most 24 characters.
- **Keywords** such as `END`, `LIN` or `CASE` cannot be used as names.
- A line holding only a name followed by `:` (a label, for example `retry:`) is ignored, because `GOTO` is not supported.
- Indentation is free. Two spaces per level is common.

## Data types and values

### Simple types

| Type | Holds | Literal examples |
|---|---|---|
| `INT` | Whole numbers | `0`, `-12`, `250` |
| `REAL` | Decimal numbers | `0.5`, `-3.25`, `.5`, `1.5E3` |
| `BOOL` | Truth values | `TRUE`, `FALSE` |
| `CHAR` | Text, only useful for messages here | `"A"` |

- Assigning a REAL to an INT **rounds** it: `i = 2.6` gives `3`.
- Assigning an INT to a REAL is always fine.
- A BOOL only accepts `TRUE`, `FALSE` or a comparison. `b = 1` is an error.
- Hexadecimal and binary literals (`'H1F'`, `'B101'`) are not supported.
- Text in double quotes (`"…"`) is used for message texts.

### Structure types

Structures are groups of named numbers. Positions and frames are structures.

| Type | Components | Used for |
|---|---|---|
| `FRAME` | `X Y Z A B C` | Coordinate frames, offsets, tools, bases |
| `POS` | `X Y Z A B C S T` | Cartesian positions |
| `E6POS` | `X Y Z A B C S T E1…E6` | Cartesian positions with external axes. This is what teaching creates |
| `AXIS` | `A1…A6` | Joint angles |
| `E6AXIS` | `A1…A6 E1…E6` | Joint angles with external axes, for example `XHOME` |

- `X Y Z` are a position in mm.
- `A B C` are rotations in degrees about **Z**, then the new **Y**, then the new **X** (KUKA's order).
- `S` (Status) and `T` (Turn) record which of several possible arm configurations was taught. The simulator stores them but ignores them; see [Positions, tools and bases](#positions-tools-and-bases).
- `E1…E6` are external axes such as a linear track. This cell has none, so they are always 0.

### Aggregates

An aggregate writes a structure value in curly braces: component name, a space, then the value, separated by commas.

```krl
P1 = {X 500, Y 0, Z 300, A 0, B 0, C 180}
HOME_AX = {A1 0, A2 -90, A3 90, A4 0, A5 0, A6 0}
off = {FRAME: X 0, Y 0, Z -50, A 0, B 0, C 0}   ; with an explicit type
```

- Values can be expressions: `{X 10 * i, Y 0}`.
- You may leave components out. Assigning `P1 = {Z 200}` changes only `Z` and keeps the other components of `P1`.
- In a motion command, missing components keep the robot's current values: `PTP {A1 30}` moves only axis 1, and `LIN {Z 400}` moves straight up or down to Z 400 in the active base.

### Components

Read or write one component with a dot:

```krl
height = P1.Z
P1.Z = P1.Z + 50
$VEL.CP = 0.4
```

Writing `P1.Z` on a variable that has never been set creates it with only `Z` filled in.

### Enum values

Some options are written with `#`: `#INITMOV`, `#TOOL`, `#BASE`, `#T1`, `#AUT`. They appear as arguments to `BAS(…)`, after relative motions (`#BASE`, `#TOOL`) and as values of `$MODE_OP`.

## Declaring variables

```krl
DECL INT count                 ; with DECL
INT count2                     ; DECL may be left out for built-in types
DECL REAL speed = 0.25         ; with a start value
DECL INT i, j, k               ; several at once
DECL BOOL done = FALSE, ok
DECL FRAME offs[6]             ; array of 6 frames: offs[1] … offs[6]
DECL INT grid[3,4]             ; 2-D array: grid[1,1] … grid[3,4]
DECL CONST REAL PITCH = 70.0   ; constant, cannot be changed
```

Rules:

- **Declare before use.** Using a name that was never declared gives "Variable … not declared".
- **Put declarations at the top of a DEF**, before the first statement. Real controllers require this. The simulator also accepts them later in the routine, but don't rely on that.
- **A variable has no value until you give it one.** Reading it first gives "Value of … not initialized".
- **Arrays start at index 1.** The size must be a whole number written directly, not a variable. Arrays cannot be given a start value in the declaration; fill them element by element, as the .dat files of the examples do.
- **Where a variable is visible:**
  - declared in a `DEF`: only inside that routine, and gone when it ends;
  - declared in the .dat file: in every routine of the program;
  - declared in `$config.dat`: in every program.
- `GLOBAL` is accepted and has no effect, since every program here is a single file.
- Two declarations of the same name in one routine is an error.

### Signals

`SIGNAL` gives an input or output a readable name.

```krl
SIGNAL DO_GRIP $OUT[2]
SIGNAL DI_OPEN $IN[3]
DO_GRIP = TRUE
WAIT FOR DI_OPEN
```

Only single signals are supported. Groups such as `SIGNAL WORD $IN[1] TO $IN[8]` are accepted, but only the first signal is used.

## Expressions and operators

### Operators

| Operator | Meaning | Works on |
|---|---|---|
| `+ - * /` | Arithmetic | INT, REAL |
| `==  <>` | Equal, not equal | numbers, BOOL, enum values |
| `<  >  <=  >=` | Comparison | numbers |
| `NOT` | Logical not | BOOL |
| `AND` | Both true | BOOL |
| `OR` | At least one true | BOOL |
| `EXOR` | Exactly one true | BOOL |
| `:` | Geometric operator: chain two frames | FRAME, POS, E6POS |
| `( )` | Grouping | anything |

- **INT / INT truncates:** `7 / 2` is `3`. Write `7 / 2.0` to get `3.5`. This is the same on a real controller.
- Dividing by zero stops the program with an error.
- Structures cannot be compared with `==`. Compare components instead: `ABS(P1.X - P2.X) < 0.1`.
- Bit operators (`B_AND`, `B_OR`, `B_NOT`, `B_EXOR`) are not supported.

### Order of evaluation

From strongest to weakest binding in the simulator:

| Order | Operators |
|---|---|
| 1 | `.` component, `[ ]` index, function calls |
| 2 | `:` geometric operator |
| 3 | unary `-` |
| 4 | `*  /` |
| 5 | `+  -` |
| 6 | `==  <>  <  >  <=  >=` |
| 7 | `NOT` |
| 8 | `AND` |
| 9 | `OR  EXOR` |

> **Always put comparisons in parentheses when you combine them with `AND` or `OR`.** On a real controller, comparisons bind *weaker* than `AND` and `OR`, so `a > 1 AND b < 2` would be read as `a > (1 AND b) < 2` and fail. Write `(a > 1) AND (b < 2)`; it means the same in both places.

### The geometric operator `:`

`A : B` means "frame `B`, expressed relative to frame `A`". The result is `B` placed in the coordinates that `A` is in.

```krl
LIN P1 : {X 0, Y 0, Z -100, A 0, B 0, C 0}   ; 100 mm along P1's tool -Z
mark = $POS_ACT : VIS_MARK                   ; camera result -> base coordinates
```

- The order matters: `A : B` is not `B : A`.
- The offset on the right is applied in the coordinate frame of the left side. For a taught point that is the tool's frame at that point. With the tool pointing down (`C 180`), tool +Z points down, so **`{Z -100}` is 100 mm up**.
- The result has the type of the left side (POS/E6POS keep `S` and `T`).
- `INV_POS(F)` gives the inverse frame, so `INV_POS(A) : B` expresses `B` relative to `A`.

## Motion commands

| Command | Path | Target |
|---|---|---|
| `PTP target` | Each axis moves to its end angle; all axes arrive together. The tool path is a curve. | Cartesian or axis |
| `LIN target` | Straight line of the TCP | Cartesian or axis |
| `CIRC aux, target` | Arc from the current position through `aux` to `target` | Cartesian |
| `PTP_REL offset` | PTP to the current position plus `offset` | Cartesian or axis |
| `LIN_REL offset` | Straight line to the current position plus `offset` | Cartesian |

`SPTP`, `SLIN`, `SCIRC`, `SPTP_REL` and `SLIN_REL` (the spline variants) are accepted and behave exactly like the commands above.

### Targets

```krl
PTP XHOME                               ; E6AXIS variable
PTP P1                                  ; E6POS variable from the .dat file
LIN {X 500, Y 100, Z 250, A 0, B 0, C 180}
PTP {A1 45, A5 30}                      ; only these axes move
LIN {Z 400}                             ; only Z changes
LIN P1 : {Z -80}                        ; computed target
LIN offs[i]                             ; array element
```

- A Cartesian target is a position of the **TCP of the active tool** in the **active base**. See [Positions, tools and bases](#positions-tools-and-bases).
- An axis target (`AXIS`, `E6AXIS` or an aggregate with `A1…A6`) gives joint angles directly. It doesn't depend on tool or base.
- The **first** motion of a program should be a PTP to a known position, normally `PTP XHOME`. On a real controller this is the BCO run that synchronises program and robot.

### Relative motion

```krl
LIN_REL {Z 50}            ; +50 mm in the BASE Z direction
LIN_REL {Z 50} #BASE      ; the same
LIN_REL {X 10} #TOOL      ; +10 mm along the TOOL X axis
LIN_REL {A 90} #TOOL      ; turn 90° about the tool Z axis
PTP_REL {A6 -45}          ; axis 6 by -45°
```

- Without `#TOOL` or `#BASE`, the offset is in the base frame (`#BASE`).
- Rotations are about the current TCP.
- `LIN_REL` with axis values is an error; use `PTP_REL` for that.

### Speed and acceleration

| Setting | Affects | Default after `BAS(#INITMOV,0)` |
|---|---|---|
| `$VEL.CP` | LIN and CIRC path speed, m/s (0.001–2) | 0.5 |
| `$VEL.ORI1` | Orientation speed on paths, °/s | 200 |
| `$ACC.CP` | Path acceleration, m/s² | 2.0 |
| `$VEL_AXIS[1…6]` | PTP speed of each axis, % of maximum | 100 |
| `$ACC_AXIS[1…6]` | PTP acceleration of each axis, % of maximum | 100 |
| `BAS(#VEL_PTP, %)` | Sets all six `$VEL_AXIS` | – |
| `BAS(#VEL_CP, m/s)` | Sets `$VEL.CP` | – |

The resulting speed is also scaled by the **override** slider (`$OV_PRO`). In **T1** mode the path speed is limited to 250 mm/s and PTP runs at 25 % of the programmed speed, as on a real controller in test mode. **AUT** runs at the programmed speed.

### Approximation

`C_PTP`, `C_DIS`, `C_VEL`, `C_ORI` and `C_SPL` after a motion are accepted, but the simulator always stops exactly at each point. On a real controller they let the robot round the corner without stopping, and the controller reads ahead (advance run) to do so. `$APO` can be set but has no effect.

### CIRC

```krl
LIN P_START
CIRC P_AUX, P_END        ; arc through P_AUX to P_END
```

- The three points (current position, `aux`, `target`) must not lie on one line.
- The orientation turns evenly from the start orientation to the end orientation.
- The circle angle option `, CA 180` is accepted but ignored: the arc always ends at `target`.

### When a motion fails

The robot doesn't start the motion, and the program stops with an error, if:

- the target is out of reach ("Workspace error");
- an axis would pass its software limit ("Software limit switch A3");
- a LIN or CIRC would pass through a wrist singularity, where axes 4 and 6 would have to spin suddenly (A5 near 0°). Use PTP instead, or change the orientation slightly;
- the gripper, the held part or the wrist would hit something ("COLLISION"). Reset the cell, or jog free, and start again.

## Positions, tools and bases

Every Cartesian position means "where the **TCP** (tool centre point) of the **active tool** is, measured in the **active base**".

- **`$TOOL`** is the frame from the robot flange to the TCP. Set it with `BAS(#TOOL, n)` to use `TOOL_DATA[n]`.
- **`$BASE`** is the frame from the world (the robot foot) to the work object. Set it with `BAS(#BASE, n)` to use `BASE_DATA[n]`.
- `BAS(#TOOL,0)` is the bare flange; `BAS(#BASE,0)` is the world frame.

Run a point with the same tool and base it was taught with. If you teach `P1` with base 1 and run `LIN P1` with base 2, the robot goes to a different place. The .dat comment that **+ PTP** writes (`; TOOL 1, BASE 0`) tells you which ones were active.

This is also what makes bases powerful: teach points once relative to a base, and when the fixture moves, change only the base.

### Orientation

With `A 0, B 0, C 180` the tool's Z axis points straight down, which is the normal pick-and-place orientation in this cell. Changing `A` then turns the gripper about the vertical axis.

### Status and Turn

A Cartesian position can usually be reached with several arm configurations (for example elbow up or elbow down). A real controller uses `S` and `T` to choose one for PTP motions. The simulator ignores them and always takes the configuration closest to where the robot is now.

## Program flow

### IF

```krl
IF $IN[2] THEN
  MsgNotify("Part gripped")
ELSE
  MsgNotify("Grip failed")
ENDIF
```

`ELSE` is optional. There is no `ELSEIF`: nest another `IF` inside `ELSE`.

### SWITCH

```krl
SWITCH VIS_COLOR
CASE 1, 3
  MsgNotify("red or blue")
CASE 2
  MsgNotify("green")
DEFAULT
  MsgNotify("other")
ENDSWITCH
```

- Works on INT and enum values.
- A `CASE` may list several values. Only the first matching case runs; there is no fall-through.
- `DEFAULT` is optional.

### FOR

```krl
FOR i = 1 TO 6
  place(i)
ENDFOR

FOR i = 10 TO 0 STEP -2
  MsgNotify("%1", i)
ENDFOR
```

- The counter must be a declared `INT`.
- `STEP` defaults to 1 and may be negative, but not 0.
- After the loop, the counter holds the first value that failed the test.

### WHILE

```krl
WHILE count < 6
  count = count + 1
ENDWHILE
```

Tested before each pass; may run zero times.

### REPEAT

```krl
REPEAT
  ok = OVH_SNAP()
UNTIL ok
```

Tested after each pass; always runs at least once.

### LOOP and EXIT

```krl
LOOP
  pick()
  IF $IN[5] THEN
    EXIT
  ENDIF
ENDLOOP
```

`LOOP` runs forever. `EXIT` leaves the innermost `LOOP`, `FOR`, `WHILE` or `REPEAT`. Use `EXIT` only inside a loop.

### HALT

`HALT` stops the program as if Stop had been pressed. Press **Start** to continue with the next line. Useful for checking a position before an important move.

## Waiting

```krl
WAIT FOR $IN[1]                     ; until input 1 is TRUE
WAIT FOR NOT $IN[2]                 ; until it is FALSE
WAIT FOR $IN[1] AND (count > 2)     ; any BOOL condition
WAIT SEC 0.5                        ; half a second
WAIT SEC 0                          ; allowed, no wait
```

- `WAIT FOR` checks its condition continuously. It may use variables, inputs, outputs and operators, but **not function calls**.
- `WAIT SEC` takes a number of seconds ≥ 0. It pauses while the program is stopped.
- A real controller stops the advance run at `WAIT`. Here there is no advance run, so nothing changes.

## Subprograms and functions

### Subprograms (DEF)

```krl
DEF cell_main()
  DECL INT n
  BAS(#INITMOV,0)
  BAS(#TOOL,1)
  BAS(#BASE,0)
  PTP XHOME
  FOR n = 1 TO 3
    visit(n)
  ENDFOR
END

DEF visit(slot:IN)
  DECL INT slot          ; give the parameter its type
  DECL FRAME off
  off = $NULLFRAME
  off.X = 60 * slot
  PTP {X 400, Y 0, Z 300, A 0, B 0, C 180} : off
END
```

- Call a subprogram by its name and arguments: `visit(n)`. Use `()` even with no arguments: `pick()`.
- Declare every parameter inside the routine with its type, as with `DECL INT slot` above.
- `:IN` passes a **copy**. Changing it inside the routine doesn't affect the caller. This is the default if you leave out `:IN`.
- `:OUT` passes the **variable itself**. Changes are seen by the caller, and the caller must pass a variable, not a value.
- `RETURN` leaves a subprogram early.
- Subprograms may call each other and themselves, up to 60 levels deep.

### Functions (DEFFCT)

```krl
DEF calc()
  DECL REAL d
  d = dist(P1, P2)
  MsgNotify("Distance %1 mm", d)
END

DEFFCT REAL dist(a:IN, b:IN)
  DECL E6POS a, b
  RETURN SQRT((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y) + (a.Z - b.Z) * (a.Z - b.Z))
ENDFCT
```

- After `DEFFCT` comes the return type, then the name.
- Every path through the function must end with `RETURN value`. Reaching `ENDFCT` without one is an error.
- A function is used inside an expression: `d = dist(P1, P2)`. A subprogram (`DEF`) has no value and cannot be used that way.

### Example: an OUT parameter

```krl
DEF out_demo()
  DECL INT total
  total = 0
  add_ten(total)
  MsgNotify("total is %1", total)   ; shows 10
END

DEF add_ten(v:OUT)
  DECL INT v
  v = v + 10
END
```

## Inputs and outputs

| Signal | Name in $config.dat | Meaning |
|---|---|---|
| `$IN[1]` | `DI_PART_AT_EYE` | A part is at the photo-eye at the end of the conveyor |
| `$IN[2]` | `DI_GRIP_PART` | Gripper closed **and** holding a part |
| `$IN[3]` | `DI_GRIP_OPEN` | Gripper fully open |
| `$IN[4]` | `DI_TRAY_READY` | Tray present and clamped |
| `$OUT[1]` | `DO_CONVEYOR` | `TRUE` runs the conveyor |
| `$OUT[2]` | `DO_GRIP_CLOSE` | `TRUE` closes the gripper, `FALSE` opens it |
| `$OUT[4]` | `DO_TRAY_CHANGE` | A change from `FALSE` to `TRUE` swaps the tray for an empty one (about 2.5 s) |

- Inputs and outputs are numbered 1–64. The ones not listed are unused.
- Inputs are read-only. `$IN[1] = TRUE` is an error.
- Reading an output gives its current state: `$OUT[1] = NOT $OUT[1]` toggles the conveyor.
- The gripper takes about 0.25 s to open or close. After closing, wait (`WAIT SEC 0.35`) or check `$IN[2]`; after opening, `WAIT FOR $IN[3]`.
- The conveyor stops a part at its end stop. Parts behind it queue up.
- The **Cell & I/O** tab shows all signals live, and lets you switch outputs by hand.

## System variables

| Variable | Type | Read/write | Meaning |
|---|---|---|---|
| `$IN[n]` | BOOL | read | Digital input n (1–64) |
| `$OUT[n]` | BOOL | read/write | Digital output n (1–64) |
| `$POS_ACT` | E6POS | read | Current TCP position in the active tool and base |
| `$AXIS_ACT` | E6AXIS | read | Current joint angles |
| `$TOOL` | FRAME | read/write | Active tool frame (flange → TCP) |
| `$BASE` | FRAME | read/write | Active base frame (world → base) |
| `$ACT_TOOL` | INT | read/write | Number of the active tool; -1 if `$TOOL` was set to a frame not in `TOOL_DATA` |
| `$ACT_BASE` | INT | read/write | Number of the active base; -1 likewise |
| `$NULLFRAME` | FRAME | read | `{X 0, Y 0, Z 0, A 0, B 0, C 0}` |
| `$WORLD` | FRAME | read | The world frame (same as `$NULLFRAME`) |
| `$VEL.CP` | REAL | read/write | Path speed for LIN/CIRC, m/s |
| `$VEL.ORI1` | REAL | read/write | Orientation speed on paths, °/s |
| `$ACC.CP` | REAL | read/write | Path acceleration, m/s² |
| `$VEL_AXIS[n]` | INT | read/write | PTP speed of axis n, % |
| `$ACC_AXIS[n]` | INT | read/write | PTP acceleration of axis n, % |
| `$APO` | structure | read/write | Approximation distances; accepted, no effect |
| `$OV_PRO` | INT | read/write | Program override 0–100 %, the same as the slider |
| `$MODE_OP` | enum | read | `#T1` or `#AUT` |
| `$TIMER[n]` | INT | read/write | Timer n (1–16) in milliseconds |
| `$TIMER_STOP[n]` | BOOL | read/write | `TRUE` = timer n stopped (the default) |

Measuring a cycle time:

```krl
DEF cycle_time()
  $TIMER[1] = 0
  $TIMER_STOP[1] = FALSE     ; start
  PTP XHOME
  $TIMER_STOP[1] = TRUE      ; stop
  MsgNotify("Cycle %1 s", $TIMER[1] / 1000.0)
END
```

## Built-in functions

### BAS – motion settings

| Call | Effect |
|---|---|
| `BAS(#INITMOV, 0)` | Reset speeds and accelerations to the defaults. Put it at the start of every program |
| `BAS(#TOOL, n)` | `$TOOL = TOOL_DATA[n]` (0 = flange) |
| `BAS(#BASE, n)` | `$BASE = BASE_DATA[n]` (0 = world) |
| `BAS(#VEL_PTP, p)` | All axes to p % of maximum speed (1–100) |
| `BAS(#ACC_PTP, p)` | All axes to p % of maximum acceleration |
| `BAS(#VEL_CP, v)` | `$VEL.CP = v` (m/s) |
| `BAS(#ACC_CP, a)` | `$ACC.CP = a` (m/s²) |

`#PTP_PARAMS` and `#CP_PARAMS` are accepted and ignored. On a real controller, inline forms write these `BAS` calls into hidden folds for you.

### Mathematics

All angles are in degrees.

| Function | Result |
|---|---|
| `ABS(x)` | Absolute value |
| `SQRT(x)` | Square root; x ≥ 0 |
| `SIN(a)`, `COS(a)`, `TAN(a)` | Sine, cosine and tangent of an angle |
| `ASIN(x)`, `ACOS(x)` | Inverse sine and cosine in degrees; x from -1 to 1 |
| `ATAN2(y, x)` | Angle of the point (x, y) in degrees, -180 to 180 |
| `INV_POS(f)` | Inverse of a frame: `f : INV_POS(f)` is `$NULLFRAME` |

### Messages

| Call | Effect |
|---|---|
| `MsgNotify(text, v1, v2, …)` | Shows an information message. `%1`, `%2` … in the text are replaced by the values that follow |
| `MsgQuit(text, v1, …)` | The same, shown as an acknowledgement message |

```krl
MsgNotify("Slot %1 placed, error %2 mm", slot, err)
```

On a real controller, `MsgNotify` and `MsgQuit` come from the KUKA message library with more parameters, and the `%1` placeholders are a simulator convenience.

### PULSE

```krl
PULSE($OUT[4], TRUE, 0.5)        ; TRUE for 0.5 s, then back to FALSE
PULSE(DO_TRAY_CHANGE, TRUE, 0.5) ; same, using the signal name
```

`PULSE(signal, value, seconds)` sets the output and changes it back after the time. The program does not wait for the pulse to end.

### Vision (simulator only)

These two functions stand in for the vision packages a real cell would use.

| Call | Returns | Sets |
|---|---|---|
| `OVH_SNAP()` | `TRUE` if a part was found | `VIS_PART`, `VIS_COLOR`, `VIS_COUNT`, `VIS_SCORE` |
| `EOE_SNAP()` | `TRUE` if a free slot marker was found | `VIS_MARK`, `VIS_MARK_ID` |

**`OVH_SNAP()`** takes an image with the overhead camera above the end of the conveyor (about 0.12 s).

- `VIS_PART` is the **grip frame** of the part closest to the pick zone, in `BASE_DATA[1]` (the conveyor), with the tool pointing down. Use it directly as a target: `BAS(#BASE,1)` then `LIN VIS_PART`.
- `A` is the part's rotation, reduced to -45°…45° because a cube looks the same every 90°.
- It fails if the conveyor is moving (motion blur), the robot is in the camera's view, or no part is visible. A failure message says which.

**`EOE_SNAP()`** takes an image with the wrist camera (about 0.08 s).

- `VIS_MARK` is the frame of the nearest free slot marker, **relative to the camera tool `TOOL_DATA[2]`**. When the camera is exactly above the marker, `X`, `Y` and `A` are 0 and `Z` is the height above it.
- Its measurement has a small scale error (about 2 %), like an uncalibrated real camera. The error shrinks as you get closer, so move by the result and measure again until the values are small.
- Covered markers (with a part on them) are not reported. The camera must look roughly straight down at the tray.

```krl
BAS(#TOOL,2)                     ; the camera is the TCP
IF EOE_SNAP() THEN
  corr = $NULLFRAME
  corr.X = VIS_MARK.X
  corr.Y = VIS_MARK.Y
  corr.A = VIS_MARK.A
  LIN_REL corr #TOOL             ; move the camera over the marker
ENDIF
```

## Cell variables in $config.dat

| Name | Type | Value / meaning |
|---|---|---|
| `TOOL_DATA[1]` | FRAME | Gripper: TCP between the fingertips, 160 mm from the flange |
| `TOOL_DATA[2]` | FRAME | Wrist camera: optical centre, Z = viewing direction |
| `BASE_DATA[1]` | FRAME | Conveyor: pick zone on the belt surface, X 450, Y -450, Z 80 |
| `BASE_DATA[2]` | FRAME | Tray, **nominal** position X 480, Y 400, Z 20. The real tray is up to 12 mm and 5° away |
| `XHOME` | E6AXIS | Home: A1 0, A2 -90, A3 90, A4 0, A5 0, A6 0 |
| `DI_…`, `DO_…` | SIGNAL | Signal names, see [Inputs and outputs](#inputs-and-outputs) |
| `VIS_PART` | FRAME | Last overhead camera result |
| `VIS_COLOR` | INT | 1 red, 2 green, 3 blue, 4 yellow |
| `VIS_COUNT` | INT | Parts in the overhead camera's view |
| `VIS_SCORE` | REAL | Match score 0–1 |
| `VIS_MARK` | FRAME | Last wrist camera result |
| `VIS_MARK_ID` | INT | Marker number = tray slot 1–6 |

The tray slots are 70 mm apart in Y and 70 mm apart in X (slot 1 at X -35, Y -70 in the tray base; slot 6 at X 35, Y 70).

## Common patterns

### Approach, act, retreat

```krl
PTP P_PICK : {Z -100}     ; fast to 100 mm above
LIN P_PICK                ; straight down
$OUT[2] = TRUE
WAIT SEC 0.35
LIN P_PICK : {Z -100}     ; straight up
```

Approach and retreat with `LIN` so the gripper moves straight along its axis. Only the long move in between is a `PTP`.

### Check before you continue

```krl
IF NOT $IN[2] THEN
  MsgNotify("No part in the gripper")
  HALT
ENDIF
```

### Positions in a grid

```krl
DEF grid_demo()
  DECL INT r, c
  DECL FRAME off
  BAS(#INITMOV,0)
  BAS(#TOOL,1)
  BAS(#BASE,0)
  PTP XHOME
  FOR r = 0 TO 1
    FOR c = 0 TO 2
      off = $NULLFRAME
      off.X = 70 * r
      off.Y = 70 * c
      PTP {X 450, Y -100, Z 300, A 0, B 0, C 180} : off
    ENDFOR
  ENDFOR
  PTP XHOME
END
```

Because the left side has `C 180`, `off.Y` here moves along the *tool* Y axis, which points the opposite way to the world Y axis. Use a base, or change the sign, if the direction matters.

### Retry until it works

```krl
DECL INT tries
tries = 0
REPEAT
  tries = tries + 1
  ok = OVH_SNAP()
  IF NOT ok THEN
    WAIT SEC 1.0
  ENDIF
UNTIL ok OR (tries >= 5)
```

### Correct with a camera, then place

This is the core of example 03:

```krl
BAS(#BASE,2)
BAS(#TOOL,2)
PTP SLOT_POS[slot] : {Z -150}    ; camera 150 mm above the nominal slot
n = 0
REPEAT
  WAIT SEC 0.1
  ok = EOE_SNAP()
  done = (ABS(VIS_MARK.X) < 0.05) AND (ABS(VIS_MARK.Y) < 0.05)
  IF NOT done THEN
    corr = $NULLFRAME
    corr.X = VIS_MARK.X
    corr.Y = VIS_MARK.Y
    corr.A = VIS_MARK.A
    LIN_REL corr #TOOL
    n = n + 1
  ENDIF
UNTIL done OR (n >= 6)
mark = $POS_ACT : VIS_MARK       ; marker in base coordinates
BAS(#TOOL,1)                     ; now the gripper is the TCP
LIN mark : {Z -20.5}             ; cube centre just above the marker
```

## Error messages

| Message | Cause and fix |
|---|---|
| `DEF expected – statements must be inside DEF … END` | Code outside a routine. Move it between `DEF` and `END` |
| `ELSE or ENDIF expected, found END` (and similar) | A block isn't closed. Add the missing `ENDIF`, `ENDFOR`, `ENDWHILE`… |
| `Variable x not declared` | Add `DECL type x`, or check the spelling |
| `Value of x not initialized` | Assign `x` before reading it |
| `Type mismatch: INT expected, got TRUE` | Wrong kind of value for the variable |
| `Component Q does not exist in FRAME` | Misspelled component |
| `$IN is write-protected` | Inputs can only be read |
| `Array index P[7] out of range` | Index below 1 or above the declared size |
| `Workspace error: target out of reach` | Target too far or too close. Check base, tool and the values |
| `Software limit switch A2` | An axis would pass its limit. Choose a different orientation |
| `wrist singularity on path` | LIN/CIRC crosses A5 = 0. Use PTP, or tilt the tool a little |
| `COLLISION: …` | Robot or part hit something. Press Reset, then fix the positions |
| `Division by zero` | Check the divisor |
| `… is a DEF, not a DEFFCT` | A subprogram was used inside an expression |
| `DEFFCT … ended without RETURN value` | Add `RETURN value` on every path |
| `OVH_SNAP: Image blurred – conveyor is moving` | Switch the conveyor off and wait about 0.3 s first |
| `OVH_SNAP: View blocked by robot` | Move the robot out of the camera's view (for example to `P_WAIT`) |

The line with the error is shown in red in the editor. Syntax errors are found when you press **Check** or **Start**; other errors stop the program at the line where they happen.

## Not supported

The simulator does not have:

- `INTERRUPT`, `TRIGGER`, `GOTO`, and the advance run;
- approximated motions: `C_…` is accepted, but the robot stops at every point;
- `STRUC` and `ENUM` declarations of your own types;
- strings as variables, string functions (`StrLen`, `SWRITE`…) and CHAR arrays;
- bit operators (`B_AND`, `B_OR`, `B_NOT`, `B_EXOR`) and `'H…'` / `'B…'` literals;
- signal groups (`SIGNAL … TO …` uses only the first signal);
- spline blocks (`SPLINE … ENDSPLINE`), conveyor tracking, external axes;
- global subprograms in other files, and `IMPORT`;
- persistent .dat values: changes the program makes are lost on the next Start.

## Syntax summary

A compact summary of what the parser accepts. `[ ]` means optional, `{ }` means repeated zero or more times, `|` separates alternatives, and capitals are keywords.

```text
src-file     = routine { routine }
routine      = DEF name ( [params] ) NL { statement } END
             | DEFFCT type name ( [params] ) NL { statement } ENDFCT
params       = param { , param }
param        = name [ :IN | :OUT ]
dat-file     = DEFDAT name [PUBLIC] NL { decl | assignment | signal } ENDDAT

statement    = decl | signal | assignment | call | motion
             | if | switch | for | while | repeat | loop
             | EXIT | HALT | RETURN [expr]
             | WAIT FOR expr | WAIT SEC expr
decl         = [GLOBAL] [DECL] [CONST] type item { , item }
item         = name [ [ int { , int } ] ] [ = expr ]
signal       = SIGNAL name $IN[int] | SIGNAL name $OUT[int]
assignment   = target = expr
target       = name { [ expr { , expr } ] | . component }
call         = name ( [ expr { , expr } ] )
motion       = (PTP | LIN | SPTP | SLIN) expr [approx]
             | (CIRC | SCIRC) expr , expr [ , CA expr ] [approx]
             | (PTP_REL | LIN_REL | SPTP_REL | SLIN_REL) expr [approx] [#BASE | #TOOL]
approx       = C_PTP | C_DIS | C_VEL | C_ORI | C_SPL
if           = IF expr THEN NL { statement } [ ELSE NL { statement } ] ENDIF
switch       = SWITCH expr NL { CASE expr { , expr } NL { statement } }
               [ DEFAULT NL { statement } ] ENDSWITCH
for          = FOR name = expr TO expr [ STEP expr ] NL { statement } ENDFOR
while        = WHILE expr NL { statement } ENDWHILE
repeat       = REPEAT NL { statement } UNTIL expr
loop         = LOOP NL { statement } ENDLOOP

expr         = operand { operator operand }
operand      = number | TRUE | FALSE | "text" | #enum | target | call
             | aggregate | ( expr ) | - operand | NOT operand
aggregate    = { [type :] component expr { , component expr } }
type         = INT | REAL | BOOL | CHAR | FRAME | POS | E6POS | AXIS | E6AXIS
```

---

KRL Playground is a learning tool. It is not affiliated with or endorsed by KUKA, and KRL behaviour is simplified. For real robots, follow the KUKA documentation for your controller and the safety rules of your cell.
