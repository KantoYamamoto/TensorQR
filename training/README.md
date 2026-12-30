# Training the hot dog model

The TensorQR model follows the architecture of [Divam Gupta’s 398-byte original](https://x.com/divamgupta/status/2137780964273316250). We trained fresh weights using [the tiny-curry trainer](https://github.com/mattn/tiny-curry/blob/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c) by Yasuhiro Matsumoto ([MIT license](tiny-curry.LICENSE.txt)).

We kept the split from [Dive into Deep Learning’s hot dog recognition dataset](https://d2l.ai/chapter_computer-vision/fine-tuning.html#hot-dog-recognition), with 2,000 training images and 800 test images. To reduce false positives on other foods, we added 249 negative training photos from [Dan Becker’s dataset](https://www.kaggle.com/datasets/dansbecker/hot-dog-not-hot-dog), originally from [Food-101, Bossard et al., ECCV 2014](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/). This repository excludes the training photos. The app’s example photos were kept out of training.

## Reproduce the model

Run the following commands in the `training` directory. The downloads and training output use about 600 MB in `work`. We used Apple Silicon, Apple clang 21, Python 3.11.18, NumPy 2.4.6 and Pillow 13.0.0. Floating-point differences across processors and compilers can affect the final weights.

```sh
set -e
python3 -m venv .venv
. .venv/bin/activate
python -m pip install numpy==2.4.6 pillow==13.0.0
mkdir -p work
cd work
curl -fL https://d2l-data.s3-accelerate.amazonaws.com/hotdog.zip -o hotdog.zip
curl -fL https://www.kaggle.com/api/v1/datasets/download/dansbecker/hot-dog-not-hot-dog -o foods.zip
curl -fL https://raw.githubusercontent.com/mattn/tiny-curry/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c -o train.c
printf '%s\n' '09bd4a15bfd4ebc402e3e434b3885228f31e96814164aed7564598d5a6eec44b  hotdog.zip' 'daa6e93b2bfe934fc1432eef870f58a1684fb26051c3d05dc5a57fdf5d5b9480  foods.zip' '7892717ff1f112372c3d20b5e58243d0df80b9707a863b387ce0487aa4aa4b42  train.c' | shasum -a 256 -c -
clang -O3 -march=native -ffast-math train.c -lm -o train
python ../prepare.py
python ../foods.py
for seed in 301 511 701 911; do ./train full 10000 "$seed" .02 .3; done
python ../export.py
python ../evaluate.py
```

Each training image yields a center crop and 15 variations using flips, zoom and color changes. For negatives, crops from the additional food images replace six of the 16 views. Training uses the original labels without a teacher model. The export script selects the best of four seeds on the D2L training set and calibrates the threshold in steps of 0.01 on that same set. It writes `hotdog.json` and `hotdog.npy`.

## Results

Seed 301 and a threshold of −0.01 gave 681 correct predictions on 800 test images resized directly to 32 × 32. A 480 × 480 center crop followed by block averaging to 32 × 32 better approximates browser preprocessing. In that test the model got 680 of 800 right, with 352 of 400 hot dogs and 328 of 400 other foods correctly classified.

Both tests ran in Python. Image resizing and camera conditions can change predictions in the browser. The model can still mistake some photos of curry for hot dogs.
