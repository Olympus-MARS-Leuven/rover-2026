# Robotone lidar obstacle avoidance

## Run the standalone demonstration

From the package directory run

    python3 -m olympus_autonomy.demo
    python3 -m unittest discover -s test -v

Each row shows seconds, state, rover centre position (metres), forward speed (m/s) and yaw rate (rad/s). Positive yaw turns left. The simulator ray-casts 360 beams at 10 Hz. The controller runs at 20 Hz. A rectangular footprint collision check runs every motion step. PASSED BOX means the whole rover passed the far edge and continued another 0.4 m along world x. Each detour leaves it on its new heading. Returning to a waypoint requires the upstream navigation goal. There is no global path planner.

## Change the scene

Edit ROVER_HEIGHT, LIDAR_OFFSET_FROM_ROOF, BOX_HEIGHT or BOXES in the demo. Beam height equals rover height plus the signed roof offset. The demonstration assumes level ground and an upright box extending from the floor. Try changing BOX_HEIGHT from 0.55 to 0.35 with the default 0.40 m mount. The collision check still sees the physical box when the beam passes over it. In Gazebo and on Robotone, Tanya supplies the measured laser mount including z in the URDF. Changing the demonstration constants does not physically change a sensor mount or its TF.

## Gazebo handoff for the CAD model

1. In config/avoid.yaml replace the example half-width (0.16 m) and half-length (0.20 m) with the maximum lateral and longitudinal extents from base_link, including wheels and protrusions. For a centred footprint use half the full dimensions. Keep the margin separate.
2. Set the measured laser pose in the URDF. Check the scan frame transforms to base_link and a box ahead appears at positive x. Confirm the controller accepts TwistStamped on /diff_drive_controller/cmd_vel and has only one command publisher.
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

For a detached lidar test use ros2 run olympus_autonomy obstacle_avoider. Play only /scan and required TF topics from the recording with ros2 bag play BAG --clock --topics /scan /tf /tf_static and start the node with --ros-args -p use_sim_time:=true. Monitor /cmd_vel_out and /autonomy/state. For live lidar use the node's normal clock. The node starts disabled.

For Gazebo, start Tanya's simulated robot, controller, TF publisher and scan/clock bridges first. Set domain 7 in every terminal. Launch the avoider with:

    ros2 launch olympus_autonomy avoid.launch.py use_sim:=true
    ros2 service call /obstacle_avoider/enable std_srvs/srv/SetBool "{data: true}"
    ros2 topic echo /autonomy/state

For simulated or real hardware, enable only after confirming the driver/controller, scan, TF, geometry and output remap. A reset of STUCK disables autonomy until enabled again:

    ros2 service call /obstacle_avoider/reset std_srvs/srv/Trigger "{}"

Real Robotone uses domain 42 and use_sim:=false. Match stamped:=true on the motor bridge. The launch file remaps the output to /diff_drive_controller/cmd_vel in sim or /cmd_vel on Robotone. Confirm the drivetrain can execute a zero-forward-speed turn. Retain the drive watchdog, perform the team's recorded-scan and Gazebo tests before hardware, then use wheels raised and supervised half-speed floor trials. Do not mix real and simulated publishers on the same domain.

## Interface and tuning

- /scan is LaserScan, sensor-data QoS. The adapter uses TF from the scan frame to base_link at the scan stamp. Positive infinity means no hit. Invalid beams are discarded. Missing TF, stale scans or too few usable beams stop motion. Scan quality assumes a full 360-degree sensor. Local blind or occluded sectors still matter.
- /cmd_vel_goal is optional TwistStamped (base_link) or Twist when stamped=false. A fresh zero goal holds still. An expired goal selects explore, per the brief. Reverse requests stop the base. Forward-plus-yaw goals receive a conservative arc check.
- /cmd_vel_out uses the selected type at the configured rate. /autonomy/state publishes on change and once per second. FOLLOW includes a speed-limited submode printed as SLOW in the demo.
- config/avoid.yaml contains starting parameters. cruise_speed and max_linear are m/s. turn_speed and max_angular are rad/s. stop_distance, slow_distance, clear_distance, pid_reference and side_view are metres from the base origin. robot_half_length, robot_half_width and margin are metres. Replace the example symmetric footprint with measurements before driving. scan_timeout, goal_timeout, stop_pause and max_turn_time are seconds. rate is Hz. min_valid_fraction is from zero to one. kp, ki and kd act on a distance error in metres to produce a speed in m/s. integral_limit bounds the accumulated error in metre-seconds. enabled controls startup, base_frame names the body frame, and stamped selects both command message types.
- PID acts only in the slow zone. The STOP rule always commands zero when the stop threshold is reached. The turn direction stays fixed until clear or timeout. If a corner would sweep into an observed point the rover holds still, then latches STUCK on timeout. A blocked or stale sensor is not evidence that the scene is clear.
- The demo omits motor lag, braking distance, sensor noise, skid and terrain. A planar lidar can miss low rocks, trenches, overhangs, dark or transparent surfaces and objects inside its minimum range. Reactive avoidance cannot guarantee an escape from every obstacle arrangement. The real scan, Gazebo and hardware tests are pending.
