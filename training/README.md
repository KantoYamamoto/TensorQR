# Training the Hot dog and Sushi models

Both models follow the architecture of [Divam Gupta’s 398-byte original](https://x.com/divamgupta/status/2137780964273316250). We trained fresh weights using [the tiny-curry trainer](https://github.com/mattn/tiny-curry/blob/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c) by Yasuhiro Matsumoto ([MIT license](tiny-curry.LICENSE.txt)).

## Hot dog

We kept the split from [Dive into Deep Learning’s hot dog recognition dataset](https://d2l.ai/chapter_computer-vision/fine-tuning.html#hot-dog-recognition), with 2,000 training images and 800 test images. To reduce false positives on other foods, we added 249 negative training photos from [Dan Becker’s dataset](https://www.kaggle.com/datasets/dansbecker/hot-dog-not-hot-dog), originally from [Food-101, Bossard et al., ECCV 2014](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/). This repository excludes the training photos. The app’s example photos were kept out of training.

### Reproduce the model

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

### Results

Seed 301 and a threshold of −0.01 gave 681 correct predictions on 800 test images resized directly to 32 × 32. A 480 × 480 center crop followed by block averaging to 32 × 32 better approximates browser preprocessing. In that test the model got 680 of 800 right, with 352 of 400 hot dogs and 328 of 400 other foods correctly classified.

Both tests ran in Python. Image resizing and camera conditions can change predictions in the browser. The model can still mistake some photos of curry for hot dogs.

## Sushi

We used the official train and test lists from [Food-101](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/) by Lukas Bossard, Matthieu Guillaumin and Luc Van Gool (ECCV 2014). Our copy came from [Dan Becker’s Kaggle mirror](https://www.kaggle.com/datasets/dansbecker/food-101). The training photos are excluded from this repository. The [sample platter](https://commons.wikimedia.org/wiki/File:Sushi_set,_Tokyo_Japan_%282010-09-14_by_Songshu888_@Pixabay_2091357%29.jpg) is a separate CC0 photo by Jack (Songshu888).

| Split | Sushi | Other foods | Purpose |
| --- | ---: | ---: | --- |
| Training | 650 | 1,900 | Fit the CNN weights |
| Validation | 100 | 100 | Choose a seed and threshold |
| Test | 250 | 250 | Evaluate the chosen model |

The preparation script reserves 100 of the 750 sushi training photos for validation. For each of the other 100 categories, it takes one validation photo and 19 training photos from the training list. It uses all 250 sushi test photos and two or three test photos per other category. It sorts the lists by filename for reproducibility.

### Reproduce the model

Run from the `training` directory. Place the extracted Food-101 folder at `work/sushi/food-101`, with `images/`, `meta/train.txt` and `meta/test.txt` under it. Use the same Python dependencies as for Hot dog. The trainer allocates space for 1,000 training indices per class, so we increase that capacity to 2,000 to fit the 1,900 negative examples.

```sh
set -e
python3 -m venv .venv
. .venv/bin/activate
python -m pip install numpy==2.4.6 pillow==13.0.0
cd work/sushi
curl -fL https://raw.githubusercontent.com/mattn/tiny-curry/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c -o train.c
printf '%s\n' '7892717ff1f112372c3d20b5e58243d0df80b9707a863b387ce0487aa4aa4b42  train.c' | shasum -a 256 -c -
sed 's/ix\[2\]\[1000\]/ix[2][2000]/' train.c > train-sushi.c
clang -O3 -march=native -ffast-math train-sushi.c -lm -o train-sushi
python ../../sushi.py
for seed in 301 511 701 911; do ./train-sushi val 10000 "$seed" .02 .3; done
python ../../export.py sushi
```

Each training photo yields a center crop and 15 variations with random crops, horizontal flips and color changes. Validation and test images only use the 480 × 480 center crop averaged down to 32 × 32. For each seed, the export script checks thresholds in steps of 0.01. If two seeds have the same validation accuracy, it favors the one with fewer errors in its weaker class. The output files are `sushi.json` and `sushi.npy`.

### Results

Seed 511 and a threshold of 0.57 gave 161 correct predictions out of 200 on validation. On the separate test set, the exported model identified 193 of 250 sushi photos and rejected 195 of 250 other foods, for 388 correct predictions out of 500 (77.6%). These figures cover the selected food photos. Close-ups of individual pieces and different camera conditions can change the result.
