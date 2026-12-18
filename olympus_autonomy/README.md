# Robotone lidar obstacle avoidance

## What works / what’s still open

- **Works offline.** The controller stops on missing or expired goals by default. It ignores returns strictly inside the physical footprint after transformation, retaining the edges and safety margin. Disabled timers publish status only. An enabled-to-disabled transition issues one stop before releasing control. The demo opts into exploration.
- **Tested.** 16 avoidance tests (including a mocked ROS adapter), 12 vision tests and an offline marker-to-avoidance check passed. A 600 s Python exploration trial covered 72.77 m with 34 turns, no model overlaps and no STUCK entries in one layout.
- **Open.** Run the combined launch with Tanya’s CAD geometry, verify the real scan transform and replay a Pi 5 bag. Agree on the motor input type, manual priority, watchdog and command multiplexer before a hardware run. No live ROS or hardware result is claimed here.

## Run the standalone demonstration

From the package directory run

    python3 -m olympus_autonomy.demo
    python3 -m unittest discover -s test -v

Each row shows seconds, state, rover centre position (metres), forward speed (m/s) and yaw rate (rad/s). Positive yaw turns left. The simulator ray-casts 360 beams at 10 Hz. The controller runs at 20 Hz. A rectangular footprint collision check runs every motion step. PASSED BOX means the whole rover passed the far edge and continued another 0.4 m along world x. Each detour leaves it on its new heading. Returning to a waypoint requires the upstream navigation goal. There is no global path planner.

## Change the scene

Edit ROVER_HEIGHT, LIDAR_OFFSET_FROM_ROOF, BOX_HEIGHT or BOXES in the demo. Beam height equals rover height plus the signed roof offset. The demonstration assumes level ground and an upright box extending from the floor. Try changing BOX_HEIGHT from 0.55 to 0.35 with the default 0.40 m mount. The collision check still sees the physical box when the beam passes over it. In Gazebo and on Robotone, Tanya supplies the measured laser mount including z in the URDF. Changing the demonstration constants does not physically change a sensor mount or its TF.

## Gazebo handoff for the CAD model

1. In config/avoid.yaml replace the example half-width (0.16 m) and half-length (0.20 m) with the maximum lateral and longitudinal extents from base_link, including wheels and protrusions. For a centred footprint use half the full dimensions. Keep the margin separate.
2. Set the measured laser pose in the URDF. Check the scan frame transforms to base_link and a box ahead appears at positive x. Check the controller topic and type against the chosen launch below. Use only one drive publisher.
3. Review stop_distance from base_link against the front extent, braking distance and turning radius (half-diagonal plus margin). The controller checks 4 cm ahead with 2 cm extra clearance and requires 3 cm beyond the turning radius on each side before leaving TURN. These settings may reject narrow gaps.
4. In isolated simulation, test one box, a narrow gap and loss of scans with the clock running. Then record 600 seconds in the boxes world. Log contacts, STUCK entries, resets and distance travelled from odometry. CAD-model results are pending.

## ROS 2 Jazzy

Use the team's agreed package layout and review drive/scripts/cmd_vel_to_motors.py and drive_sequence.py in your checkout before integration. Copy the olympus_autonomy directory into a ROS workspace src directory, or merge its contents with the team's existing package. From the workspace root:

    source /opt/ros/jazzy/setup.bash
    export ROS_DOMAIN_ID=7
    colcon build --packages-select olympus_autonomy --symlink-install
    source install/setup.bash
    colcon test --packages-select olympus_autonomy
    colcon test-result --verbose

## Irina’s marker simulation

Use the new drive/sim/avoid_marker.launch.py on the avoidance branch. It includes the existing computer_vision launch, adds a GPU lidar to a temporary model and supplies the same mount to TF. Leave the original vision launch unchanged. Run only the combined launch. The original launch alone bypasses avoidance.

From the avoidance repository root with Jazzy and the built package sourced, create a separate vision checkout once. Skip the worktree command if that checkout already exists. The tested vision revision is fc59370.

    export ROS_DOMAIN_ID=7 ROS_AUTOMATIC_DISCOVERY_RANGE=LOCALHOST GZ_PARTITION=olympus_marker_test
    git fetch origin computer_vision
    git worktree add --detach ../rover-vision fc59370db2e00d02b7af66ac5f0c665fd4596825
    VISION="$(realpath ../rover-vision/drive/sim)"
    python3 "$VISION/make_landmarks.py"
    python3 "$VISION/make_test_rover.py"
    python3 drive/sim/check_avoid_marker.py "$VISION"
    ros2 launch drive/sim/avoid_marker.launch.py vision_sim:="$VISION" rover_urdf:="$HOME/olympus_ws/sim_models/test_rover/test_rover.urdf" robot_half_length:=0.30 robot_half_width:=0.26

The dimensions above include the stand-in wheels. For Tanya’s model pass her plain URDF and measured extents about base_footprint. Set laser_x, laser_y, laser_z and laser_yaw relative to that frame. Defaults are 0, 0, 0.40 m and 0 rad. The example stop_distance is 0.55 m. Review the camera pose too. Run one instance at a time because the included launch uses a shared temporary camera file. Requires the vision dependencies, ros_gz_sim, ros_gz_bridge, tf2_ros and Gazebo sensors.

In another sourced terminal on domain 7 with the same discovery settings, verify /scan, the laser transform and one publisher on the simulated drive input. Then enable in simulation.

    ros2 topic echo /scan --once --field header
    ros2 run tf2_ros tf2_echo base_footprint laser
    # Stop tf2_echo with Ctrl+C before continuing.
    ros2 topic info /model/rover/cmd_vel --verbose
    ros2 service call /obstacle_avoider/enable std_srvs/srv/SetBool "{data: true}"
    ros2 topic echo /autonomy/state

The follower sends Twist on /cmd_vel_goal. Only the avoider sends Twist to /model/rover/cmd_vel. Terminate follow_marker while approaching and check zero velocity within goal_timeout plus a timer period. Disable with data: false and verify no subsequent velocity samples. The publisher can still appear in topic info. A process crash cannot send a final stop, so the real drive needs its own watchdog.

## Other setups

The separate avoid.launch.py defaults to TwistStamped on /diff_drive_controller/cmd_vel in simulation. On hardware use_sim:=false isolates output on /autonomy/cmd_vel pending arbitration. This changes the previous direct hardware remap. The gamepad uses Twist. Agree with Tanya on a single type and a single owner of /cmd_vel. A possible arrangement uses separate manual and autonomous Twist inputs to twist_mux, manual priority and a compatible motor bridge. No mux is installed here. Keep domain 42 separate from simulation. Reset STUCK via /obstacle_avoider/reset (std_srvs/srv/Trigger), then re-enable.

## Pi 5 scan capture and detached replay

With the rover stationary and motor power disconnected, start the real lidar and its measured TF on the Pi. Confirm /scan has data. Record about 25 seconds with an initially clear view, then a box in front, left and right, then clear again. Note the box positions and mount. Send the entire bag directory with metadata.yaml.

    ros2 bag record -o pi5_lidar /scan /tf /tf_static
    # Ctrl+C to finish
    ros2 bag info pi5_lidar

On an isolated computer with no motor bridge, use ROS_DOMAIN_ID=7 and ROS_AUTOMATIC_DISCOVERY_RANGE=LOCALHOST in every sourced terminal. Verify the bag contains the transform from base_link to the scan frame, or supply the measured static TF separately. Use the measured footprint in the config. Run these in separate terminals, starting playback last.

    ros2 run olympus_autonomy obstacle_avoider --ros-args --params-file "$(ros2 pkg prefix --share olympus_autonomy)/config/avoid.yaml" -p use_sim_time:=true -p enabled:=true -p explore:=true -r /cmd_vel_out:=/review/avoid_cmd
    ros2 topic echo /review/avoid_cmd
    ros2 topic echo /autonomy/state
    ros2 bag play pi5_lidar --clock --topics /scan /tf /tf_static

Exploration here supplies motion requests for a detached scan test only. Check forward requests in clear space, stopping at a blocking obstacle and absence of false stops from internal returns. A stationary scan cannot show a successful physical turn. Test scan timeout separately with the clock still advancing. Ending bag playback can freeze simulated time.

## Interface and tuning

- /scan is LaserScan, sensor-data QoS. The adapter uses TF from the scan frame to base_link at the scan stamp. Positive infinity means no hit. Invalid beams are discarded. Missing TF, stale scans or too few usable beams stop motion. Scan quality assumes a full 360-degree sensor. Local blind or occluded sectors still matter.
- /cmd_vel_goal accepts TwistStamped (base_link) or Twist when stamped=false. A fresh zero goal holds still. Missing goals stop by default. Set explore:=true at launch for standalone exploration before the first goal. Once a goal arrives, expiry stops motion even in explore mode. Disable clears the goal and starts a new session on re-enable. Reverse requests stop the base. Forward-plus-yaw goals receive a conservative arc check.
- /cmd_vel_out uses the selected type at the configured rate. /autonomy/state publishes on change and once per second. FOLLOW includes a speed-limited submode printed as SLOW in the demo.
- config/avoid.yaml contains starting parameters. cruise_speed and max_linear are m/s. turn_speed and max_angular are rad/s. stop_distance, slow_distance, clear_distance, pid_reference and side_view are metres from the base origin. robot_half_length, robot_half_width and margin are metres. Replace the example symmetric footprint with measurements before driving. scan_timeout, goal_timeout, stop_pause and max_turn_time are seconds. rate is Hz. min_valid_fraction is from zero to one. kp, ki and kd act on a distance error in metres to produce a speed in m/s. integral_limit bounds the accumulated error in metre-seconds. enabled controls startup, base_frame names the body frame, and stamped selects both command message types.
- PID acts only in the slow zone. The STOP rule always commands zero when the stop threshold is reached. The turn direction stays fixed until clear or timeout. If a corner would sweep into an observed point the rover holds still, then latches STUCK on timeout. A blocked or stale sensor is not evidence that the scene is clear.
- The demo omits motor lag, braking distance, sensor noise, skid and terrain. A planar lidar can miss low rocks, trenches, overhangs, dark or transparent surfaces and objects inside its minimum range. Reactive avoidance cannot guarantee an escape from every obstacle arrangement. The real scan, Gazebo and hardware tests are pending.
