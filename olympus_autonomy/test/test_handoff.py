"""Regression tests for the approach and manual-control handoff, without ROS."""
import importlib.util
import math
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch

from olympus_autonomy.controller import Controller, Settings, scan_points


class HandoffTests(unittest.TestCase):
    def test_missing_stale_future_and_recovery(self):
        c = Controller(Settings())
        self.assertEqual(c.tick(0, [], 0), (0, 0))
        for stamp in (0.5, 1.01, math.nan):
            self.assertEqual(c.tick(1, [], 1, goal=(.1, .2, stamp)), (0, 0))
        self.assertEqual(c.tick(1.05, [], 1.05, goal=(.1, .2, 1.05)), (.1, .2))

    def test_expiry_interrupts_turn_even_if_exploration_selected(self):
        for explore in (False, True):
            c = Controller(Settings(explore=explore))
            for t in (0., .5):
                c.tick(t, [(.4, 0)], t, goal=(.1, 0., t))
            self.assertEqual(c.state, "TURN")
            self.assertEqual(c.tick(1, [], 1, goal=(.1, 0., .5)), (0, 0))
            self.assertEqual(c.state, "IDLE")

    def test_self_returns_and_physical_edges(self):
        c = Controller(Settings(explore=True))
        self.assertEqual(c.tick(0, [(.05, 0), (-.19, -.15), (.19, .15)], 0), (.15, 0))
        for point in ((.20, 0), (.201, 0), (.1, .16), (.1, -.161)):
            self.assertEqual(Controller(Settings(explore=True)).tick(0, [point], 0), (0, 0))
        c.tick(.1, [(.05, 0), (.4, 0)], .1)
        self.assertEqual(c.state, "STOP")
        self.assertNotEqual(c.tick(.6, [(.05, 0), (.4, 0)], .6)[1], 0)

    def test_transform_before_mask(self):
        c = Controller(Settings(explore=True))
        for offset, speed in ((0., .15), (.18, 0.)):
            pts = scan_points([.05, math.inf], 0, .1, .05, 25, (offset,0,1,0,0,1), .8)
            self.assertEqual(c.tick(0, pts, 0)[0], speed)

    def test_disabled_publisher_with_mock_ros(self):
        modules = {name: MagicMock() for name in (
            "rclpy", "rclpy.node", "rclpy.time", "rclpy.qos", "rclpy.signals",
            "sensor_msgs.msg", "geometry_msgs.msg", "std_msgs.msg", "std_srvs.srv", "tf2_ros")}
        class FakeNode:
            def __init__(self, name):
                self.create_publisher = lambda *a: MagicMock()
                self.create_subscription = self.create_service = self.create_timer = MagicMock()
                self.declare_parameter = lambda k, v: SimpleNamespace(value=v)
                self.get_logger = MagicMock()
                self.get_clock = MagicMock()
        modules["rclpy.node"].Node = FakeNode
        spec = importlib.util.spec_from_file_location("olympus_autonomy._test_adapter",
                Path(__file__).resolve().parents[1] / "olympus_autonomy/node.py")
        adapter = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, modules):
            spec.loader.exec_module(adapter)
            n = adapter.Avoider()
            n.seconds = lambda: 1.
            n.tick()
            n.reset_cb(None, SimpleNamespace())
            n.disable()
            n.cmd.publish.assert_not_called()
            n.enable_cb(SimpleNamespace(data=True), SimpleNamespace())
            n.points, n.scan_time, n.goal = [], 1., (.1, 0., 1.)
            n.tick()
            self.assertEqual(n.cmd.publish.call_args.args[0].twist.linear.x, .1)
            n.enable_cb(SimpleNamespace(data=False), SimpleNamespace())
            self.assertEqual(n.cmd.publish.call_args.args[0].twist.linear.x, 0.)
            n.tick()
            n.goal_cb(None)
            n.disable()
            self.assertIsNone(n.goal)
            self.assertEqual(n.cmd.publish.call_count, 2)
