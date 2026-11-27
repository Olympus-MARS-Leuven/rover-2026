#!/usr/bin/env python3
"""Mirror: the virtual Robotone copies the real one.

Reads the wheel counts of the 4 motors (cumulative, signed) from the drive
board, turns them into the position and direction of the robot (odometry), and
moves the virtual robot in the simulation with the same motion.

    counts (M1..M4)  ->  distance of the left and right side
                     ->  forward speed v and turning speed w
                     ->  /model/rover/cmd_vel  (the simulation follows it)
                     ->  /mirror/odom          (the pose we computed, for the comparison)

Skid-steering robot (fixed wheels):
    d_left  = average distance of the left wheels
    d_right = average distance of the right wheels
    ds      = (d_left + d_right) / 2
    dtheta  = (d_right - d_left) / track_width     (positive = turn left)

INTERFACE (to agree with the firmware people, nothing is decided yet):
  counts_topic: std_msgs/Int32MultiArray, 4 values M1..M4, cumulative and signed,
  positive = the motor drives Robotone forward. Change count_signs if not.

PLACEHOLDERS until measured on the real robot: counts_per_rev, wheel_diameter,
track_width. The real values depend on the encoder, the gear ratio and the robot.

Safety for the simulation: no counts for `timeout` seconds -> the virtual robot
gets a zero command, and a zero is sent on shutdown.

Olympus MARS, 2026.
"""

import math

import rclpy
from rclpy.node import Node
from rcl_interfaces.msg import ParameterDescriptor
from geometry_msgs.msg import Twist
from nav_msgs.msg import Odometry
from std_msgs.msg import Int32MultiArray

DYNAMIC = ParameterDescriptor(dynamic_typing=True)  # so that -p x:=1 and -p x:=1.0 both work


class Mirror(Node):
    def __init__(self):
        super().__init__('mirror')

        self.declare_parameter('counts_topic', '/drive/wheel_counts')
        self.declare_parameter('cmd_topic', '/model/rover/cmd_vel')
        self.declare_parameter('odom_topic', '/mirror/odom')
        self.declare_parameter('counts_per_rev', 1000.0, DYNAMIC)   # counts per wheel turn (PLACEHOLDER)
        self.declare_parameter('wheel_diameter', 0.086, DYNAMIC)    # m (PLACEHOLDER)
        self.declare_parameter('track_width', 0.30, DYNAMIC)        # m (PLACEHOLDER)
        self.declare_parameter('left_motors', [0, 1])
        self.declare_parameter('right_motors', [2, 3])
        self.declare_parameter('count_signs', [1, 1, 1, 1])
        self.declare_parameter('timeout', 0.5, DYNAMIC)             # s without counts -> zero
        self.declare_parameter('rate', 20.0, DYNAMIC)               # Hz
        self.declare_parameter('max_jump', 100000, DYNAMIC)         # counts; bigger = board reset

        p = self.get_parameter
        self.cpr = float(p('counts_per_rev').value)
        self.diameter = float(p('wheel_diameter').value)
        self.track = float(p('track_width').value)
        self.left = [int(i) for i in p('left_motors').value]
        self.right = [int(i) for i in p('right_motors').value]
        self.signs = [int(i) for i in p('count_signs').value]
        self.timeout = float(p('timeout').value)
        self.max_jump = float(p('max_jump').value)
        rate = float(p('rate').value)
        counts_topic = str(p('counts_topic').value)
        cmd_topic = str(p('cmd_topic').value)
        odom_topic = str(p('odom_topic').value)

        if self.cpr <= 0.0 or self.diameter <= 0.0 or self.track <= 0.0 or rate <= 0.0:
            raise ValueError('counts_per_rev, wheel_diameter, track_width and rate must be > 0')
        if not self.left or not self.right:
            raise ValueError('left_motors and right_motors must not be empty')
        for i in self.left + self.right:
            if not 0 <= i <= 3:
                raise ValueError(f'motor index {i} is not between 0 and 3')
        if len(self.signs) != 4:
            raise ValueError('count_signs needs 4 values')

        self.m_per_count = math.pi * self.diameter / self.cpr

        self.cmd_pub = self.create_publisher(Twist, cmd_topic, 10)
        self.odom_pub = self.create_publisher(Odometry, odom_topic, 10)
        self.create_subscription(Int32MultiArray, counts_topic, self.on_counts, 10)

        self.prev = None          # counts of the previous message
        self.prev_time = None
        self.last_counts = None   # time of the last good counts message
        self.x = 0.0
        self.y = 0.0
        self.th = 0.0
        self.v = 0.0
        self.w = 0.0
        self.create_timer(1.0 / rate, self.tick)

        self.get_logger().warn(
            'counts_per_rev, wheel_diameter and track_width are PLACEHOLDERS until measured')
        self.get_logger().info(
            f'Reading {counts_topic}, moving the virtual robot on {cmd_topic}, '
            f'pose on {odom_topic}. {self.m_per_count * 1000:.3f} mm per count, '
            f'track {self.track} m, left={self.left}, right={self.right}')

    def on_counts(self, msg):
        data = list(msg.data)
        if len(data) < 4:
            self.get_logger().warn('Counts message has fewer than 4 values: ignored',
                                   throttle_duration_sec=2.0)
            return
        data = data[:4]
        now = self.get_clock().now()

        if self.prev is None:                      # first message: only the starting point
            self.prev, self.prev_time, self.last_counts = data, now, now
            return

        delta = [(data[i] - self.prev[i]) * self.signs[i] for i in range(4)]
        dt = (now - self.prev_time).nanoseconds * 1e-9
        self.prev, self.prev_time = data, now

        if any(abs(d) > self.max_jump for d in delta):
            self.get_logger().warn('Counts jumped (board reset?): starting again from here')
            self.last_counts = now
            return
        if dt <= 0.0:
            return

        d_left = sum(delta[i] for i in self.left) / len(self.left) * self.m_per_count
        d_right = sum(delta[i] for i in self.right) / len(self.right) * self.m_per_count
        ds = (d_left + d_right) / 2.0
        dth = (d_right - d_left) / self.track

        self.x += ds * math.cos(self.th + dth / 2.0)
        self.y += ds * math.sin(self.th + dth / 2.0)
        self.th += dth
        self.v = ds / dt
        self.w = dth / dt
        self.last_counts = now

    def tick(self):
        now = self.get_clock().now()
        if self.last_counts is None or (now - self.last_counts).nanoseconds * 1e-9 > self.timeout:
            self.v = self.w = 0.0                  # no fresh counts: the virtual robot stops

        cmd = Twist()
        cmd.linear.x = float(self.v)
        cmd.angular.z = float(self.w)
        self.cmd_pub.publish(cmd)

        odom = Odometry()
        odom.header.stamp = now.to_msg()
        odom.header.frame_id = 'odom'
        odom.child_frame_id = 'base_link'
        odom.pose.pose.position.x = float(self.x)
        odom.pose.pose.position.y = float(self.y)
        odom.pose.pose.orientation.z = math.sin(self.th / 2.0)
        odom.pose.pose.orientation.w = math.cos(self.th / 2.0)
        odom.twist.twist.linear.x = float(self.v)
        odom.twist.twist.angular.z = float(self.w)
        self.odom_pub.publish(odom)

    def stop(self):
        self.cmd_pub.publish(Twist())


def main():
    rclpy.init()
    node = Mirror()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        try:
            node.stop()
        except Exception:
            pass
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == '__main__':
    main()
