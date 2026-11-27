#!/usr/bin/env python3
"""SYNTHETIC wheel counts, to test the mirror without the real robot.

Pretends to be the drive board: reads the motor percentages from
/drive/motor_cmd (what cmd_vel_to_motors.py sends) and publishes cumulative
wheel counts on /drive/wheel_counts.

This is NOT the real robot. The motors are ideal (no ramp, no dead zone, no
load). Use the `slip` parameter to make some wheels turn less than commanded,
for example -p slip:="[1.0, 1.0, 0.9, 0.9]" (right side 10 % slower), to see how
the mirror reacts to a difference. Anything shown with this node must be called
synthetic.

Like the MCU, it stops after `timeout` seconds without a command.

Olympus MARS, 2026.
"""

import math

import rclpy
from rclpy.node import Node
from rcl_interfaces.msg import ParameterDescriptor
from std_msgs.msg import Int16MultiArray, Int32MultiArray

DYNAMIC = ParameterDescriptor(dynamic_typing=True)


class FakeWheelCounts(Node):
    def __init__(self):
        super().__init__('fake_wheel_counts')

        self.declare_parameter('cmd_topic', '/drive/motor_cmd')
        self.declare_parameter('counts_topic', '/drive/wheel_counts')
        self.declare_parameter('counts_per_rev', 1000.0, DYNAMIC)   # same as the mirror (PLACEHOLDER)
        self.declare_parameter('wheel_diameter', 0.086, DYNAMIC)    # m (PLACEHOLDER)
        self.declare_parameter('max_wheel_speed', 0.50, DYNAMIC)    # m/s of a wheel at 100 %
        self.declare_parameter('slip', [1.0, 1.0, 1.0, 1.0], DYNAMIC)
        self.declare_parameter('timeout', 0.5, DYNAMIC)
        self.declare_parameter('rate', 50.0, DYNAMIC)

        p = self.get_parameter
        self.cpr = float(p('counts_per_rev').value)
        self.diameter = float(p('wheel_diameter').value)
        self.vmax = float(p('max_wheel_speed').value)
        self.slip = [float(s) for s in p('slip').value]
        self.timeout = float(p('timeout').value)
        rate = float(p('rate').value)
        cmd_topic = str(p('cmd_topic').value)
        counts_topic = str(p('counts_topic').value)

        if len(self.slip) != 4:
            raise ValueError('slip needs 4 values')
        if self.cpr <= 0.0 or self.diameter <= 0.0 or rate <= 0.0:
            raise ValueError('counts_per_rev, wheel_diameter and rate must be > 0')

        self.pct = [0.0] * 4
        self.last_cmd = None
        self.counts = [0.0] * 4
        self.last_tick = None

        self.pub = self.create_publisher(Int32MultiArray, counts_topic, 10)
        self.create_subscription(Int16MultiArray, cmd_topic, self.on_cmd, 10)
        self.create_timer(1.0 / rate, self.tick)
        self.get_logger().warn(f'SYNTHETIC wheel counts from {cmd_topic} on {counts_topic}: '
                               'this is not the real robot')

    def on_cmd(self, msg):
        data = list(msg.data)
        self.pct = [float(data[i]) if i < len(data) else 0.0 for i in range(4)]
        self.last_cmd = self.get_clock().now()

    def tick(self):
        now = self.get_clock().now()
        if self.last_tick is None:
            self.last_tick = now
            return
        dt = (now - self.last_tick).nanoseconds * 1e-9
        self.last_tick = now

        stale = self.last_cmd is None or (now - self.last_cmd).nanoseconds * 1e-9 > self.timeout
        pct = [0.0] * 4 if stale else self.pct
        for i in range(4):
            speed = pct[i] / 100.0 * self.vmax * self.slip[i]          # m/s of this wheel
            self.counts[i] += speed * dt / (math.pi * self.diameter) * self.cpr

        msg = Int32MultiArray()
        msg.data = [int(round(c)) for c in self.counts]
        self.pub.publish(msg)


def main():
    rclpy.init()
    node = FakeWheelCounts()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        if rclpy.ok():
            rclpy.shutdown()


if __name__ == '__main__':
    main()
