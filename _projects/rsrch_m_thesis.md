---
layout: page
title: Real-Time Computer Vision on NVIDIA Jetson
description: Detecting and tracking objects in live video for autonomous vehicles during my master’s thesis at Aalto University.
img: assets/img/projects/rsrch_m_thesis/main.png
importance: 4
category: AI Systems & GPU Computing
tags:
  - Computer Vision
  - GPUs
  - Edge inference
giscus_comments: true
---

[← All projects]({{ '/projects/' | relative_url }})
{: .project-back }

**Aalto University · 2020**

During my six-month internship at Aalto University, I worked on detecting and tracking objects in live video for autonomous vehicles. The challenge was to process incoming frames quickly enough to keep up with the scene as it changed.

## Processing video on the device

I used Python and OpenCV to work with the video stream and YOLOv4 to detect objects. I tested two NVIDIA platforms, the Jetson Nano and a model from the Jetson Xavier family.

{% include figure.html path="assets/img/projects/rsrch_m_thesis/pipeline.svg" alt="An onboard camera streams video to a Jetson device for object detection with YOLOv4 and tracking across frames." class="img-fluid rounded" loading="eager" %}

To reduce latency, we split the workload into parallel processes. This allowed parts of the pipeline to run at the same time while keeping computation on the connected device.

## Master’s thesis

*Object Detection Based on Real-Time Video Streaming*

<details markdown="1">
<summary>Read the abstract (translated from French)</summary>

The integration of artificial intelligence and the Internet of Things (IoT) has been an active research topic in recent years, particularly with the emergence of high-speed internet and 5G. Connected machines are increasingly required to perform difficult tasks that cannot be easily carried out under human control.

This thesis proposes an approach that uses an onboard camera, a Global Positioning System (GPS) module, and a machine learning model to detect and track objects.

This approach is more cost-effective and adaptable to autonomous vehicle environments. Our framework improved execution time, including latency, by dividing tasks into parallel processes. This reduced processing time, and we implemented object detection using YOLO V4, with the ability to perform calculations on the connected device to save time and distribute tasks.

The test results showed that the object tracking framework we designed performed well in overcoming obstacles along the route. Its implementation achieved promising performance, opening the possibility of exploring new applications in domains such as tourism and crime prevention.

</details>

<br>
<p>
If you have any feedback or comments, please feel free to leave them in the section below.

Thank you!

</p>
