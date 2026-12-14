---
layout: page
title: Large-Scale Computational Pathology
description: Building a GPU-accelerated pipeline to extract features from whole-slide pathology images.
img: assets/img/projects/rsrch_phd_aidigpath/main.png
importance: 2
category: Scientific Machine Learning
tags:
  - Computer Vision
  - Machine learning
  - Features engineering
giscus_comments: true
---

[← All projects]({{ '/projects/' | relative_url }})
{: .project-back }

**Emory University & Georgia Tech · 2024**

During my research visit to Prof. Anant Madabhushi’s group at Emory University and Georgia Tech, I developed a GPU-accelerated feature extraction pipeline for large-scale digital pathology research.

## Computational scale

<dl class="pathology-scale">
  <div><dt>Whole-slide images</dt><dd>40,000+</dd></div>
  <div><dt>Data volume</dt><dd>≈ 20 TB</dd></div>
  <div><dt>GPUs</dt><dd>16</dd></div>
  <div><dt>HPC servers</dt><dd>4</dd></div>
</dl>

## Computational challenges

Processing whole-slide pathology images at this scale requires careful coordination of computational resources. My work involved partitioning image collections into batches, automating job allocation and managing feature extraction workloads across multiple GPU-equipped servers.

## Research collaboration

This work formed part of my doctoral research at the University of Helsinki, investigating computational approaches to prostate cancer assessment in collaboration with the Madabhushi Lab.

Related work was presented at the **2025 ASCO Genitourinary Cancers Symposium** in San Francisco.

<div class="row">
  <div class="col-md-6">
    {% include figure.html path="assets/img/projects/rsrch_phd_aidigpath/batouche_madabushi.jpg" alt="Oussama Batouche with Prof. Anant Madabhushi" caption="Research visit · Atlanta, 2024" sizes="(min-width: 768px) 370px, 100vw" class="img-fluid rounded z-depth-1" zoomable=true %}
  </div>
  <div class="col-md-6">
    {% include figure.html path="assets/img/projects/rsrch_phd_aidigpath/batouche_sanfrancisco.jpeg" alt="Oussama Batouche at the ASCO GU symposium in San Francisco" caption="ASCO GU · San Francisco, February 2025" sizes="(min-width: 768px) 370px, 100vw" class="img-fluid rounded z-depth-1" zoomable=true %}
  </div>
</div>

[View published conference abstract](https://ascopubs.org/doi/10.1200/JCO.2025.43.5_suppl.329) · [Abstract PDF](https://ascopubs.org/doi/pdf/10.1200/JCO.2025.43.5_suppl.329)
