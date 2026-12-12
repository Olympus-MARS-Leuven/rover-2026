from setuptools import setup

setup(name="olympus_autonomy", version="0.1.0", packages=["olympus_autonomy"],
      data_files=[
        ("share/ament_index/resource_index/packages", ["resource/olympus_autonomy"]),
        ("share/olympus_autonomy", ["package.xml"]),
        ("share/olympus_autonomy/launch", ["launch/avoid.launch.py"]),
        ("share/olympus_autonomy/config", ["config/avoid.yaml"])],
      install_requires=["setuptools"], tests_require=["pytest"],
      entry_points={"console_scripts":[
        "obstacle_avoider = olympus_autonomy.node:main",
        "avoid_demo = olympus_autonomy.demo:main"]})
