---
layout: page
title: LLM Inference Optimisation on AMD GPUs
description: Developing benchmarking tools and identifying performance bottlenecks in interactive and batch LLM inference at QuTwo.
img: assets/img/projects/llm-inference-cover.jpg
image_alt: Illustration of a GPU chip surrounded by copper traces on a circuit board.
importance: 1
category: AI Systems & GPU Computing
recent: true
recent_order: 0
role: Benchmarking tool development
field: GPU Computing
tags: [LLM Inference, GPU Computing, Performance Engineering, Benchmarking]
---

[← All projects]({{ '/projects/' | relative_url }})
{: .project-back }

**QuTwo · 2026–Present**

As a Member of Technical Staff at [QuTwo](https://qutwo.com/), I work on optimising large language model inference on AMD GPUs, covering both interactive serving and batch inference workloads.

{% include figure.html path="assets/img/projects/llm-inference.svg" alt="Interactive serving tracks the delay before the first token and between tokens. Batch inference tracks the amount of work completed over time." class="img-fluid rounded" loading="eager" caption="Illustrative request timelines. Each block represents a generated token." %}

## Benchmarking inference performance

Interactive applications and batch processing place different demands on inference systems. While interactive applications require responsive token generation, batch workloads benefit from maximising the amount of work completed within a given time.

I developed benchmarking tools to evaluate inference performance across both workloads, tracking metrics including:

- Time to first token (TTFT)
- Inter-token latency (ITL)
- End-to-end latency
- Throughput
- GPU memory usage

These tools helped identify performance bottlenecks and guide further optimisation efforts.

{{ page.tags | join: " · " }}
{: .caption }
