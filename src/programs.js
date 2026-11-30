// ===================== programs.js : $config.dat and example programs =====================
const CONFIG_DAT = `DEFDAT $CONFIG
; ===== KRL Playground - cell configuration (read-only) =====
; ---- Tools: frames relative to the robot flange ----
DECL FRAME TOOL_DATA[16]
TOOL_DATA[1]={X 0.0,Y 0.0,Z 160.0,A 0.0,B 0.0,C 0.0}  ; GRIPPER: TCP centred between the fingertips
TOOL_DATA[2]={X 60.0,Y 0.0,Z 90.0,A 0.0,B 0.0,C 0.0}  ; EOE_CAM: wrist camera optical centre, Z = view axis
; ---- Bases: frames relative to WORLD (robot foot) ----
DECL FRAME BASE_DATA[32]
BASE_DATA[1]={X 450.0,Y -450.0,Z 80.0,A 0.0,B 0.0,C 0.0}  ; CONVEYOR: pick zone on the belt surface
BASE_DATA[2]={X 480.0,Y 400.0,Z 20.0,A 0.0,B 0.0,C 0.0}   ; TRAY: nominal tray fixture, top surface
; ---- Home position ----
DECL E6AXIS XHOME={A1 0.0,A2 -90.0,A3 90.0,A4 0.0,A5 0.0,A6 0.0,E1 0.0,E2 0.0,E3 0.0,E4 0.0,E5 0.0,E6 0.0}
; ---- I/O map ----
SIGNAL DI_PART_AT_EYE $IN[1]    ; photo-eye at the end of the conveyor
SIGNAL DI_GRIP_PART   $IN[2]    ; gripper closed AND holding a part
SIGNAL DI_GRIP_OPEN   $IN[3]    ; gripper fully open
SIGNAL DI_TRAY_READY  $IN[4]    ; tray present and clamped
SIGNAL DO_CONVEYOR    $OUT[1]   ; TRUE = conveyor runs
SIGNAL DO_GRIP_CLOSE  $OUT[2]   ; TRUE = close gripper, FALSE = open
SIGNAL DO_TRAY_CHANGE $OUT[4]   ; rising edge = swap the tray for an empty one
; ---- Vision results (written by OVH_SNAP() and EOE_SNAP()) ----
DECL FRAME VIS_PART    ; grip frame of the part in BASE_DATA[1] (tool Z pointing down)
DECL INT VIS_COLOR     ; 1 red, 2 green, 3 blue, 4 yellow
DECL INT VIS_COUNT     ; number of parts in the field of view
DECL REAL VIS_SCORE    ; match score 0..1
DECL FRAME VIS_MARK    ; marker frame relative to the wrist camera TOOL_DATA[2]
DECL INT VIS_MARK_ID   ; marker number = tray slot 1..6
ENDDAT
`;

const EXAMPLES = [
  {
    id: 'basics', title: '01  Motion basics (PTP / LIN / CIRC)',
    src: `&ACCESS RVP
DEF basics()
  ; Lesson 1: the three basic motion types.
  ; Press STEP to run one line at a time and watch the robot.
  ;FOLD INI
  BAS(#INITMOV,0)
  ;ENDFOLD
  BAS(#TOOL,1)          ; $TOOL = TOOL_DATA[1]  (gripper TCP)
  BAS(#BASE,0)          ; $BASE = $NULLFRAME     (world)

  PTP XHOME             ; first motion = BCO run to home
  PTP P1                ; point-to-point: fastest, path not defined
  $VEL.CP = 0.25        ; path speed for LIN/CIRC in m/s
  LIN P2                ; straight line at $VEL.CP
  LIN P3
  CIRC P4, P5           ; arc through auxiliary point P4 to end point P5
  LIN P1
  LIN_REL {Z 100}       ; 100 mm up, relative, in the BASE frame
  LIN_REL {A 45} #TOOL  ; turn 45 deg around the tool Z axis
  PTP {A1 30}           ; move axis 1 only (partial E6AXIS aggregate)
  PTP XHOME
END
`,
    dat: `DEFDAT basics
; Points taught in BASE 0 (world) with TOOL 1 (gripper).
; C 180 means the tool Z axis points straight down.
DECL E6POS P1={X 500.0,Y 0.0,Z 300.0,A 0.0,B 0.0,C 180.0}
DECL E6POS P2={X 500.0,Y 150.0,Z 300.0,A 0.0,B 0.0,C 180.0}
DECL E6POS P3={X 650.0,Y 150.0,Z 300.0,A 0.0,B 0.0,C 180.0}
DECL E6POS P4={X 800.0,Y 0.0,Z 300.0,A 0.0,B 0.0,C 180.0}
DECL E6POS P5={X 650.0,Y -150.0,Z 300.0,A 0.0,B 0.0,C 180.0}
ENDDAT
`},
  {
    id: 'io', title: '02  Conveyor & gripper I/O (no vision)', random: false,
    src: `&ACCESS RVP
DEF io_basics()
  ; Lesson 2: digital I/O, WAIT FOR, IF and FOR loops.
  ; Parts are picked at ONE taught position. Loading this example turns
  ; OFF "Random part & tray positions" (Cell tab), so it works.
  ; Now switch randomness ON, reset the cell and run it again:
  ; parts arrive shifted/rotated -> missed grips and even collisions.
  ; -> This is why example 03 uses cameras.
  DECL INT i
  ;FOLD INI
  BAS(#INITMOV,0)
  ;ENDFOLD
  BAS(#TOOL,1)
  BAS(#BASE,0)
  $OUT[2] = FALSE              ; open the gripper
  WAIT FOR $IN[3]              ; ...and wait until it is open
  PTP XHOME
  FOR i = 1 TO 3
    BAS(#BASE,0)
    PTP P_WAIT
    $OUT[1] = TRUE             ; conveyor on
    WAIT FOR $IN[1]            ; photo-eye sees a part
    $OUT[1] = FALSE            ; conveyor off
    WAIT SEC 0.3
    BAS(#BASE,1)               ; conveyor base
    PTP P_PICK : {Z -100}      ; 100 mm above (tool Z points down!)
    LIN P_PICK
    $OUT[2] = TRUE             ; close gripper
    WAIT SEC 0.35
    LIN P_PICK : {Z -100}
    IF $IN[2] THEN
      MsgNotify("Part %1 gripped", i)
      BAS(#BASE,2)             ; tray base
      PTP P_PLACE[i] : {Z -100}
      LIN P_PLACE[i]
      $OUT[2] = FALSE
      WAIT FOR $IN[3]
      LIN P_PLACE[i] : {Z -100}
    ELSE
      MsgNotify("Part %1 missed - it was not where we expected", i)
      $OUT[2] = FALSE
      WAIT FOR $IN[3]
      BAS(#BASE,0)
      PTP P_WAIT
      $OUT[1] = TRUE           ; push the missed part to the end stop
      WAIT SEC 1.5
      $OUT[1] = FALSE
    ENDIF
  ENDFOR
  BAS(#BASE,0)
  PTP XHOME
END
`,
    dat: `DEFDAT io_basics
DECL E6POS P_WAIT={X 350.0,Y -150.0,Z 400.0,A 0.0,B 0.0,C 180.0}   ; BASE 0
DECL E6POS P_PICK={X 0.0,Y 0.0,Z 20.0,A 0.0,B 0.0,C 180.0}        ; BASE 1: cube centre
DECL E6POS P_PLACE[3]                                              ; BASE 2: slot centres
P_PLACE[1]={X -35.0,Y -70.0,Z 20.0,A 0.0,B 0.0,C 180.0}
P_PLACE[2]={X 35.0,Y -70.0,Z 20.0,A 0.0,B 0.0,C 180.0}
P_PLACE[3]={X -35.0,Y 0.0,Z 20.0,A 0.0,B 0.0,C 180.0}
ENDDAT
`},
  {
    id: 'vision', title: '03  Vision pick & precision place',
    src: `&ACCESS RVP
DEF vision_cell()
  ; ------------------------------------------------------------
  ; Vision-guided pick & precision place (kitting cell)
  ;  1. conveyor feeds a cube to the photo-eye
  ;  2. overhead camera OVH_SNAP() measures position + rotation
  ;  3. robot picks the cube from the belt
  ;  4. wrist camera EOE_SNAP() centres on the slot marker
  ;     (visual servoing loop), then the cube is placed on it
  ;  5. after 6 parts the full tray is exchanged
  ; ------------------------------------------------------------
  DECL INT slot, trays
  ;FOLD INI
  BAS(#INITMOV,0)
  ;ENDFOLD
  $VEL.CP = 0.6
  BAS(#TOOL,1)
  BAS(#BASE,0)
  DO_GRIP_CLOSE = FALSE
  WAIT FOR DI_GRIP_OPEN
  PTP XHOME
  trays = 0
  LOOP
    WAIT FOR DI_TRAY_READY
    $TIMER[1] = 0
    $TIMER_STOP[1] = FALSE
    FOR slot = 1 TO 6
      pick_part()
      place_part(slot)
    ENDFOR
    $TIMER_STOP[1] = TRUE
    trays = trays + 1
    MsgNotify("Tray %1 complete - %2 s", trays, $TIMER[1] / 1000.0)
    BAS(#TOOL,1)
    BAS(#BASE,0)
    PTP P_WAIT
    PULSE(DO_TRAY_CHANGE, TRUE, 0.5)   ; request an empty tray
    WAIT SEC 0.6
  ENDLOOP
END

DEF pick_part()
  DECL BOOL done
  DECL FRAME pick
  done = FALSE
  REPEAT
    BAS(#TOOL,1)
    BAS(#BASE,0)
    PTP P_WAIT                     ; out of the overhead camera's view
    IF NOT DI_PART_AT_EYE THEN
      DO_CONVEYOR = TRUE
      WAIT FOR DI_PART_AT_EYE
      DO_CONVEYOR = FALSE
    ENDIF
    WAIT SEC 0.3                   ; belt must stand still (no motion blur)
    IF OVH_SNAP() THEN
      BAS(#BASE,1)                 ; VIS_PART is given in the conveyor base
      pick = VIS_PART
      PTP pick : {Z -80}           ; 80 mm above the part (tool Z points down)
      LIN pick
      DO_GRIP_CLOSE = TRUE
      WAIT SEC 0.35
      LIN pick : {Z -100}
      IF DI_GRIP_PART THEN
        done = TRUE
      ELSE
        MsgNotify("Grip failed - retrying")
        DO_GRIP_CLOSE = FALSE
        WAIT FOR DI_GRIP_OPEN
      ENDIF
    ELSE
      WAIT SEC 1.0
    ENDIF
  UNTIL done
END

DEF place_part(slot:IN)
  DECL INT slot, n
  DECL BOOL centred
  DECL FRAME corr, mark
  BAS(#BASE,2)                     ; nominal tray base (real tray is shifted!)
  BAS(#TOOL,2)                     ; wrist camera is the TCP now
  PTP SLOT_POS[slot] : {Z -150}    ; camera 150 mm above the nominal slot
  ; ---- visual servoing: correct until the marker is centred ----
  n = 0
  centred = FALSE
  REPEAT
    WAIT SEC 0.1                   ; settle before taking the image
    IF NOT EOE_SNAP() THEN
      MsgNotify("Slot %1: no marker found", slot)
      HALT
    ENDIF
    IF (ABS(VIS_MARK.X) < 0.05) AND (ABS(VIS_MARK.Y) < 0.05) AND (ABS(VIS_MARK.A) < 0.05) THEN
      centred = TRUE
    ELSE
      corr = $NULLFRAME
      corr.X = VIS_MARK.X
      corr.Y = VIS_MARK.Y
      corr.A = VIS_MARK.A
      LIN_REL corr #TOOL           ; move in camera coordinates
      n = n + 1
    ENDIF
  UNTIL centred OR (n >= 6)
  MsgNotify("Slot %1 aligned after %2 correction(s)", slot, n)
  ; ---- place: put the gripper TCP on the measured marker frame ----
  mark = $POS_ACT : VIS_MARK       ; marker frame in the tray base
  BAS(#TOOL,1)                     ; switch to the gripper TCP
  LIN mark : {Z -70}
  LIN mark : {Z -20.5}             ; cube centre 20 mm above the marker
  DO_GRIP_CLOSE = FALSE
  WAIT FOR DI_GRIP_OPEN
  LIN mark : {Z -90}
END
`,
    dat: `DEFDAT vision_cell
DECL E6POS P_WAIT={X 350.0,Y -150.0,Z 400.0,A 0.0,B 0.0,C 180.0}  ; BASE 0, TOOL 1
; Nominal slot frames in BASE_DATA[2] (tray), tool pointing down
DECL FRAME SLOT_POS[6]
SLOT_POS[1]={X -35.0,Y -70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[2]={X 35.0,Y -70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[3]={X -35.0,Y 0.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[4]={X 35.0,Y 0.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[5]={X -35.0,Y 70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[6]={X 35.0,Y 70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
ENDDAT
`},
  {
    id: 'sort', title: '04  Exercise: sort by colour',
    src: `&ACCESS RVP
DEF color_sort()
  ; Exercise: red and blue parts go into the tray, all other
  ; colours are dropped into the reject area on the table.
  ; Uses SWITCH on VIS_COLOR. Try to extend it yourself:
  ;  - re-use place_part() from example 03 for precise placing
  ;  - count the rejects and show them with MsgNotify
  DECL INT slot, rejects
  DECL FRAME pick, off
  ;FOLD INI
  BAS(#INITMOV,0)
  ;ENDFOLD
  $VEL.CP = 0.6
  $OUT[2] = FALSE
  WAIT FOR $IN[3]
  PTP XHOME
  slot = 1
  rejects = 0
  WHILE slot <= 6
    BAS(#TOOL,1)
    BAS(#BASE,0)
    PTP P_WAIT
    IF NOT $IN[1] THEN
      $OUT[1] = TRUE
      WAIT FOR $IN[1]
      $OUT[1] = FALSE
    ENDIF
    WAIT SEC 0.3
    IF OVH_SNAP() THEN
      BAS(#BASE,1)
      pick = VIS_PART
      PTP pick : {Z -80}
      LIN pick
      $OUT[2] = TRUE
      WAIT SEC 0.35
      LIN pick : {Z -100}
      IF $IN[2] THEN
        SWITCH VIS_COLOR
        CASE 1, 3                  ; red, blue -> tray
          BAS(#BASE,2)
          PTP SLOT_POS[slot] : {Z -100}
          LIN SLOT_POS[slot] : {Z -21}
          $OUT[2] = FALSE
          WAIT FOR $IN[3]
          LIN_REL {Z -100} #TOOL
          slot = slot + 1
        DEFAULT                    ; everything else -> reject area
          BAS(#BASE,0)
          off = $NULLFRAME
          off.X = -45 * rejects    ; next free spot in the reject area
          PTP P_REJECT : off
          $OUT[2] = FALSE
          WAIT FOR $IN[3]
          rejects = rejects + 1
          MsgNotify("Rejected part (colour %1), total %2", VIS_COLOR, rejects)
        ENDSWITCH
      ELSE
        $OUT[2] = FALSE
        WAIT FOR $IN[3]
      ENDIF
    ENDIF
  ENDWHILE
  BAS(#BASE,0)
  PTP XHOME
END
`,
    dat: `DEFDAT color_sort
DECL E6POS P_WAIT={X 350.0,Y -150.0,Z 400.0,A 0.0,B 0.0,C 180.0}
DECL E6POS P_REJECT={X 150.0,Y -480.0,Z 120.0,A 0.0,B 0.0,C 180.0}
DECL FRAME SLOT_POS[6]
SLOT_POS[1]={X -35.0,Y -70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[2]={X 35.0,Y -70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[3]={X -35.0,Y 0.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[4]={X 35.0,Y 0.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[5]={X -35.0,Y 70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
SLOT_POS[6]={X 35.0,Y 70.0,Z 0.0,A 0.0,B 0.0,C 180.0}
ENDDAT
`},
  {
    id: 'empty', title: '05  Empty program (teach your own)',
    src: `&ACCESS RVP
DEF my_program()
  ;FOLD INI
  BAS(#INITMOV,0)
  ;ENDFOLD
  BAS(#TOOL,1)
  BAS(#BASE,0)
  PTP XHOME
  ; Jog the robot (Jog tab), put the cursor here and press
  ; "+ PTP" or "+ LIN" to record the current position.

  PTP XHOME
END
`,
    dat: `DEFDAT my_program
ENDDAT
`},
];
