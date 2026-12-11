"""Turn the rover towards the target ArUco marker and drive up to it.

Version 2 of follow_marker.py, for Gazebo and the real camera.
  - publishes what it WANTS to do on /cmd_vel_goal (brief sections 2-3). Until
    PID obstacle_avoider exists (Sajed), the launch file remaps /cmd_vel_goal
    straight to the rover.
  - Twist or TwistStamped with parameter `stamped` (default true, brief section 3)
  - state on /autonomy/state, on change and once per second (brief section 3)
  - units: metres, seconds, radians (marker_size in m, facing_angle in rad)
  - node clock only, never time.time(); works with use_sim_time
  - zero at start-up, when images stop, and on Ctrl+C
  - camera focal length from /camera/camera_info, never hard-coded
Changes from version 1 of my og file in /camera:
  - image conversion handles rgb8 (Gazebo) as well as bgr8, and row padding
  - camera topics use sensor-data QoS (best effort; receives from any camera)
  - commands come from a 20 Hz timer, not from the image callback, and are
    ZERO when no image arrives for image_timeout (Gazebo keeps the last command
    forever otherwise)
  - target_id parameter (-1 = nearest marker of any ID, like version 1)
  - one missed frame no longer makes the rover spin (target_timeout, lost_pause)
  - search stops after search_timeout
  - distance from the marker's vertical edges (stays right on a turned box face)
  - every number is a ROS parameter (see follow_logic.Params)
The detection itself is unchanged: aruco_detector.ArucoProcessor.

Not yet as in the brief: detection and approach are one node here. The brief
splits them into aruco_detector (/vision/aruco/target) and aruco_approach.

Usage:
    python3 follow_marker.py                         # publishes TwistStamped on /cmd_vel_goal
    python3 follow_marker.py --ros-args -p use_sim_time:=true -p stamped:=false \
        -r cmd_vel_goal:=/model/rover/cmd_vel         # sim (marker_sim.launch.py does this)

Listens to:  /camera/image_raw       the frames (Gazebo or a real camera)
             /camera/camera_info     the focal length of the camera
Sends:       /cmd_vel_goal           TwistStamped (or Twist with -p stamped:=false)
             /autonomy/state         SEARCH / TURN / APPROACH / HOLD / LOST / GAVE_UP / NO_IMAGES
             /aruco/image_annotated  the frame with the markers and what the rover is doing
"""
import math
import os
import sys
from dataclasses import fields

import cv2
import rclpy
from geometry_msgs.msg import Twist, TwistStamped
from rclpy.node import Node
from rclpy.qos import qos_profile_sensor_data
from rclpy.signals import SignalHandlerOptions
from sensor_msgs.msg import CameraInfo, Image
from std_msgs.msg import String

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from aruco_detector import ArucoProcessor                          # noqa: E402  (my aruco detector, unchanged)
from follow_logic import (FollowLogic, Params, Target, distance_from_vertical_edges,  # noqa: E402
                          image_to_bgr)


class FollowMarker(Node):
    def __init__(self):
        super().__init__("follow_marker")
        self.declare_parameter("target_id", 51)          # -1 = nearest marker of any ID
        self.declare_parameter("dictionary", "5X5_100")  # ERC: 5x5, IDs 51-64
        self.declare_parameter("marker_size", 0.150)     # m, ERC: black square only, without the white border
        self.declare_parameter("rate", 20.0)             # Hz, command rate
        self.declare_parameter("stamped", True)          # brief: TwistStamped by default; false for rover
        self.declare_parameter("publish_annotated", True)
        defaults = Params()
        for f in fields(Params):                         # stop_at, k_turn, ... (see follow_logic.py)
            self.declare_parameter(f.name, getattr(defaults, f.name))
        params = Params(**{f.name: self.get_parameter(f.name).value for f in fields(Params)})
        self.logic = FollowLogic(params)
        self.target_id = int(self.get_parameter("target_id").value)
        self.stamped = bool(self.get_parameter("stamped").value)
        self.annotate = bool(self.get_parameter("publish_annotated").value)

        self.processor = None  # made once we know the camera's focal length
        self.status = "waiting for camera"
        self.last_state = None
        self.create_subscription(CameraInfo, "camera/camera_info", self.on_camera_info,
                                 qos_profile_sensor_data)
        self.create_subscription(Image, "camera/image_raw", self.on_image, qos_profile_sensor_data)
        self.cmd_pub = self.create_publisher(TwistStamped if self.stamped else Twist, "cmd_vel_goal", 10)
        self.image_pub = self.create_publisher(Image, "aruco/image_annotated", 10)
        self.state_pub = self.create_publisher(String, "autonomy/state", 10)
        self.last_state_pub_t = None
        self.create_timer(1.0 / float(self.get_parameter("rate").value), self.on_timer)
        self.publish_cmd(0.0, 0.0)                       # start stopped
        self.get_logger().info(
            f"follow_marker: target_id={self.target_id}, stop_at={params.stop_at} m, "
            f"{'TwistStamped' if self.stamped else 'Twist'} on {self.cmd_pub.topic_name}")

    def now(self):
        return self.get_clock().now().nanoseconds * 1e-9

    def on_camera_info(self, msg):
        # k is the camera matrix: k[0] = focal length in pixels, k[2] = x of the image centre
        if self.processor is None and msg.k[0] > 0:
            self.focal, self.center_x = msg.k[0], msg.k[2]
            self.marker_m = float(self.get_parameter("marker_size").value)
            # my ArucoProcessor takes cm: convert only here
            self.processor = ArucoProcessor(self.get_parameter("dictionary").value,
                                            marker_cm=self.marker_m * 100.0, focal=self.focal)
            self.get_logger().info(f"camera: focal {self.focal:.0f} px, image centre x {self.center_x:.0f}")

    def on_image(self, msg):
        if self.processor is None:
            self.get_logger().warn("no valid camera_info yet", throttle_duration_sec=5.0)
            return
        try:
            frame = image_to_bgr(msg)
        except ValueError as e:
            self.get_logger().error(str(e), throttle_duration_sec=5.0)
            return
        detections, annotated = self.processor.process(frame)  # my detector

        wanted = [d for d in detections if self.target_id < 0 or d.marker_id == self.target_id]
        target = None
        if wanted:
            # nearest = biggest in the image (also handles 2 faces of the same box)
            marker = min(wanted, key=lambda d: d.distance_cm)
            # angle between the middle of the image and the marker: negative = left, positive = right
            angle = math.atan2(marker.center[0] - self.center_x, self.focal)
            # vertical edges only: stays right when the box face is turned (see follow_logic.py)
            distance = distance_from_vertical_edges(marker.corners, self.focal, self.marker_m)
            target = Target(distance, angle, marker.marker_id)
        self.logic.on_image(self.now(), target)

        if self.annotate:
            cv2.putText(annotated, f"[{self.logic.state}] {self.status}", (10, 30),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 200, 255), 2)
            out = Image()
            out.header, out.height, out.width = msg.header, annotated.shape[0], annotated.shape[1]
            out.encoding, out.step = "bgr8", annotated.shape[1] * 3
            out.data = annotated.tobytes()
            self.image_pub.publish(out)

    def on_timer(self):
        forward, turn, self.status = self.logic.command(self.now())
        self.publish_cmd(forward, turn)
        t = self.now()
        changed = self.logic.state != self.last_state
        if changed:                                      # log changes only
            self.last_state = self.logic.state
            self.get_logger().info(f"{self.logic.state}: {self.status}")
        # brief: state on change + 1 Hz
        if changed or self.last_state_pub_t is None or t - self.last_state_pub_t >= 1.0:
            self.last_state_pub_t = t
            self.state_pub.publish(String(data=self.logic.state))

    def publish_cmd(self, forward, turn):
        if self.stamped:
            msg = TwistStamped()
            msg.header.stamp = self.get_clock().now().to_msg()
            msg.header.frame_id = "base_link"
            msg.twist.linear.x, msg.twist.angular.z = float(forward), float(turn)
        else:
            msg = Twist()
            msg.linear.x, msg.angular.z = float(forward), float(turn)
        self.cmd_pub.publish(msg)


def main():
    # NO signal handler: Ctrl+C raises KeyboardInterrupt while ROS still works,
    # so the stop command below really goes out.
    rclpy.init(signal_handler_options=SignalHandlerOptions.NO)
    node = FollowMarker()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node.publish_cmd(0.0, 0.0)  # stop the rover when we quit
        node.destroy_node()
        rclpy.try_shutdown()


if __name__ == "__main__":
    main()
