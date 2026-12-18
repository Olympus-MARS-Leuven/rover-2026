"""Offline interop check. Run from the repository root with the vision sim path."""
from pathlib import Path
import sys

vision = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent
sys.path.insert(0, str(vision / "marker"))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "olympus_autonomy"))
from follow_logic import FollowLogic, Target
from olympus_autonomy.controller import Controller, Settings

camera = FollowLogic()
avoid = Controller(Settings(robot_half_width=.26, robot_half_length=.30, stop_distance=.55))


def step(t, target, points):
    camera.on_image(t, target)
    v, w, _ = camera.command(t)
    return avoid.tick(t, points, t, goal=(v, w, t))


far = Target(2., 0., 51)
assert step(0., None, []) == (0., .4)
assert step(.1, far, [(.05, 0.)]) == (.25, 0.)
assert step(.2, far, [(.53, 0.)]) == (0., 0.) and avoid.state == "STOP"
assert step(.8, far, [(.53, 0.)])[1] != 0
assert step(.9, Target(.95, 0., 51), []) == (0., 0.)
assert step(1., far, [])[0] > 0
v, w, _ = camera.command(1.)
assert avoid.tick(1.5, [], 1.5, goal=(v, w, 1.)) == (0., 0.)
assert step(1.6, far, None) == (0., 0.)
print("Passed search, approach, self return, stop, turn, hold, goal loss and scan loss.")
