import math
import unittest
from olympus_autonomy.controller import Controller, Settings, scan_points
from olympus_autonomy.demo import simulate


class AvoidanceTests(unittest.TestCase):
    def test_keep_turning_room_on_approach(self):
        c = Controller(Settings(explore=True))
        # Outside the straight corridor but close to the next swept circle.
        self.assertEqual(c.tick(0, [(0.23, 0.25)], 0), (0, 0))
        self.assertEqual(c.state, "STOP")

    def test_turn_until_lateral_clearance(self):
        c = Controller(Settings(explore=True))
        c.tick(0, [(0.4, 0)], 0)
        v, w = c.tick(0.5, [(0.5, 0.30)], 0.5)
        self.assertEqual(c.state, "TURN")
        self.assertEqual(v, 0)
        self.assertNotEqual(w, 0)
        self.assertGreater(c.tick(0.6, [(0.5, 0.36)], 0.6)[0], 0)
        self.assertEqual(c.state, "FOLLOW")

    def test_empty_and_bad_scans(self):
        def convert(values):
            return scan_points(values,0,0.1,0.2,12,(0,0,1,0,0,1),.8)
        assert convert([math.inf]*10) == []
        for invalid in [math.nan,-math.inf,.1,15]:
            assert convert([invalid]*10) is None
        assert convert([.3]) == [(.3,0)]


    def check_stop_pause_and_turn(self,side,sign):
        c = Controller(Settings(explore=True))
        points = [(.40,0),(.1,side)]
        assert c.tick(0,points,0,goal=(.25,0.,0)) == (0,0)
        assert c.state == "STOP"
        assert c.tick(.45,points,.45) == (0,0)
        assert c.tick(.5,points,.5) == (0,sign*.5)
        assert c.tick(.6,[],.6) == (.15,0)


    def test_stale_and_footprint(self):
        c = Controller(Settings(explore=True))
        assert c.tick(0,[(.3,.22)],0) == (.15,0)
        assert c.tick(1,[],0) == (0,0)
        assert c.tick(2,None,2) == (0,0)
        assert c.tick(3,[],3,False) == (0,0)
        assert c.tick(4,[],4,goal=(0.,0.,4)) == (0,0)
        assert c.tick(5,[],5,goal=(0.,0.,4)) == (0,0)


    def test_sweep_stuck_and_reset(self):
        c = Controller(Settings(explore=True))
        for t in (0,.5,10.6):
            assert c.tick(t,[(.25,0)],t) == (0,0)
        assert c.state == "STUCK"
        assert c.tick(11,[],11) == (0,0)
        c.reset()
        assert c.tick(12,[],12) == (.15,0)


    def test_pid(self):
        c = Controller(Settings(explore=True))
        assert c.slow_speed(.65,.15,0) == 0
        assert 0 < c.slow_speed(.60,.15,.05) < .15
        for _ in range(500):
            c.slow_speed(.60,.15,.05)
        assert abs(c.integral) <= c.p.integral_limit


    def check_passes_box(self,lo,hi,direction):
        result,path = simulate(.4,[(1.2,1.65,lo,hi,.55)],False)
        assert result == "PASSED BOX" and direction*path[-1][1] > .3


    def test_invisible_box(self):
        result,_ = simulate(.4,[(1.2,1.65,-.50,.12,.35)],False)
        assert result == "COLLISION"

    def test_left_obstacle(self):
        self.check_stop_pause_and_turn(.6,-1)

    def test_right_obstacle(self):
        self.check_stop_pause_and_turn(-.6,1)

    def test_left_detour(self):
        self.check_passes_box(-.50,.12,1)

    def test_right_detour(self):
        self.check_passes_box(-.12,.50,-1)
