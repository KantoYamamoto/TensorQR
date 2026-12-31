# External fastener checks

Treat the two sources separately. In this sample, the camera and the label are perfectly confounded. Accuracy on the combined records could reward detecting a grayscale camera or the background. Source photographs can show the same hardware repeatedly. The group counts measure source files. Use the two checks to look for failure modes.

## Positive examples on a steel beam

Ricardo Correia and Ricardo Carvalho, [Annotated Image Dataset for Vision-Based Bolt Detection in Steel Connections for Robotic Deconstruction](https://data.mendeley.com/datasets/kg6gc5sx7y/1), Mendeley Data, version 1 (2026), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We cropped and resized the original photographs and assigned the external hex head label to the selected series.

The archive uses a single Bolt category. It includes whole fasteners, product illustrations and side views. Before inference, we visually reviewed all 194 boxes in the validation and test splits, then the 17 full frames of the two-day steel beam series. This series shows mounted heads with solid hexagonal faces. We saw no exposed studs or open nut centers. We kept every annotation in files beginning with `IMG-20240911-WA` or `IMG-20240912-WA` in these two splits. This gave 48 validation and 24 test boxes. We excluded the training split because of augmentation.

This is a **positive-only** test. The original labels do not identify the exact fastener subtype. Some individual crops are too small to judge in isolation. We retained them, including oblique and blurred views. Before resizing, 49 of the 72 square crops had sides shorter than 32 pixels. The 17 photographs appear to show repeated views of the same assembly. They cannot establish 72 independent trials, a false alarm rate, or a performance guarantee.

For each box, use a centered square of side 1.25 times the longer box dimension, rounded to pixels. Resize to 32 × 32 RGB with Pillow bilinear interpolation. With Pillow 13.0.0, each prepared RGB block was unique. None matched the 1,153 RF100-VL crops used in development and testing.

## Provisional negatives on a metal housing

Narjes Karami, [Component Detection Dataset](https://doi.org/10.5281/zenodo.19689558), Zenodo (2026), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We mapped the screw annotations to a provisional negative class, cropped the frames and converted monochrome intensities into three equal RGB channels. The Roboflow project metadata in `data.yaml` says Private. The author published the ZIP openly under CC BY 4.0 on Zenodo. The source images are not bundled here.

The archive contains only a `train` directory. We used none of its images for training. Of the 328 frames, take all 81 `raw_left` images to avoid counting stereo and rectified views of the same scene. Keep the 319 actual screw annotations, skip missing screws, and apply the same square geometry as above. Exclude the nine boxes whose expanded square crosses a frame edge, leaving 310 crops from 81 images. No RGB crop was identical to another or to the development data.

We reviewed all 319 annotated screw crops visually before inference. The clear views show round heads with star-shaped recesses. Some views are blurred or in shadow. The annotations distinguish presence from absence, without an official subtype. This stress test assumes the installed screws are non-targets. It cannot establish how often a model rejects every kind of non-target fastener in a different installation.

## Reproduction

Download the [steel beam archive](https://data.mendeley.com/public-api/zip/kg6gc5sx7y/download/1) and [screw archive](https://zenodo.org/records/19689558/files/Screw%20Detection.yolov8.zip?download=1). The script accepts the Mendeley ZIP or the YOLO ZIP inside it. It verifies the SHA-256 of each YOLO archive, records file names and hashes, and writes one source photograph ID per crop.

```sh
python3 training/inspection/bolts/external_bolts.py beam .work/beam-all.zip .work/beam
python3 training/inspection/bolts/external_bolts.py screws .work/screw.zip .work/housing
```

Expected SHA-256 for each `test32.bin` with Pillow 13.0.0

| Source | SHA-256 |
| --- | --- |
| Beam | `8cd96b5ce1a4ad4cf4ef90f16f124755d4ae4483539b4c5007f6ab3d9c64d43c` |
| Housing | `46629142286cb8c21ff02e3ce6f64b8adb636f51fbef152f5d95c878ee580a1d` |
