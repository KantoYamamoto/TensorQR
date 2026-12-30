# Training the TensorQR classifiers

Hot dog and Sushi follow the architecture of [Divam Gupta’s 398-byte original](https://x.com/divamgupta/status/2137780964273316250). We trained fresh weights using [the tiny-curry trainer](https://github.com/mattn/tiny-curry/blob/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c) by Yasuhiro Matsumoto ([MIT license](tiny-curry.LICENSE.txt)).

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

## Cat and Mug

These are separate binary CNNs. Both use the same 450-weight network as Sushi. Only the packed model data is needed at inference time. The demo uses separate CC0 photos. Training and evaluation images stay outside the repository.

### Cat

The positive class comprises domestic cats from [The Oxford-IIIT Pet Dataset](https://www.robots.ox.ac.uk/~vgg/data/pets/) by Parkhi, Vedaldi, Zisserman and Jawahar. Negatives include dogs from the same dataset, 95 categories from [CIFAR-100](https://www.cs.toronto.edu/~kriz/cifar.html) by Krizhevsky, Nair and Hinton (excluding large carnivores), and food photos from [Hot Dog – Not Hot Dog](https://www.kaggle.com/datasets/dansbecker/hot-dog-not-hot-dog). We reserved validation photos from the training splits. The test photos come from the respective test splits. To reduce overlap between splits, we discarded training and validation views whose 8 × 8 RGB thumbnail or reflection was within a root mean square error of 10 of a held-out thumbnail.

| Split | Cats | Dogs | Other CIFAR-100 objects | Food |
| --- | ---: | ---: | ---: | ---: |
| Training | 994 | 1,599 | 1,425 | 477 |
| Validation | 185 | 93 | 76 | 19 |
| Test | 1,183 | 600 | 475 | 108 |

The longer schedule with seed 701 and threshold 0.62 gave 270/373 correct on validation. On the test set, Cat identified 903/1,183 cats and rejected 825/1,183 other images (1,728/2,366 overall, 73.0%). Dogs were a frequent source of false positives. It classified 246/600 dogs as cats.

### Mug

The labels and boxes come from [Google Open Images](https://storage.googleapis.com/openimages/web/download_v7.html). We used the Mug label (`/m/02jvh9`) for positives and sampled negatives from 32 other classes including bottles, bowls, kettles, teapots, food and animals. We excluded images with any Mug box from the negative pool. Coffee cup can overlap with Mug, so we did not use it as a negative category.

[mug.py](mug.py) selects one object per image and crops a square centered on its annotation, with room for context. The side is 1.45 times the longer box edge, capped at the shorter image dimension. Both classes use this procedure. The validation set combines 39 examples per class from the official validation split and 101 per class reserved from the training split. The test uses only the official test split.

| Split | Mugs | Other objects |
| --- | ---: | ---: |
| Training | 1,406 | 1,600 |
| Validation | 140 | 140 |
| Test | 142 | 142 |

The longer schedule with seed 511 and threshold 0.32 gave 216/280 correct on validation. On the test set, Mug identified 105/142 mugs and rejected 103/142 other objects (208/284 overall, 73.2%). These results apply to object-centered crops. A mug occupying only a small part of a scene may be missed.

### Reproduce Cat and Mug

Use the Python environment described under Hot dog. The two models can be trained independently. Run the following commands from the `training` directory. The source downloads, image files and intermediate data are kept in `work`. The Mug preparation step downloads about 2.3 GB of annotations and 900 MB of photos. You can resume interrupted downloads by repeating the fetch step.

```sh
set -e
. .venv/bin/activate
mkdir -p work/cat work/mug
curl -fL https://raw.githubusercontent.com/mattn/tiny-curry/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c -o work/train.c
echo '7892717ff1f112372c3d20b5e58243d0df80b9707a863b387ce0487aa4aa4b42  work/train.c' | shasum -a 256 -c -

(
  cd work/cat
  for file in images annotations; do
    curl -fL "https://www.robots.ox.ac.uk/~vgg/data/pets/data/$file.tar.gz" -o "$file.tar.gz"
  done
  curl -fL https://www.cs.toronto.edu/~kriz/cifar-100-binary.tar.gz -o cifar-100-binary.tar.gz
  curl -fL https://www.kaggle.com/api/v1/datasets/download/dansbecker/hot-dog-not-hot-dog -o foods.zip
  python ../../cat.py
)

(
  cd work/mug
  python -m pip install requests
  host=https://storage.googleapis.com/openimages
  curl -fL "$host/v7/oidv7-class-descriptions-boxable.csv" -o boxable.csv
  curl -fL "$host/v6/oidv6-train-annotations-bbox.csv" -o train.csv
  for split in validation test; do
    curl -fL "$host/v5/$split-annotations-bbox.csv" -o "$split.csv"
  done
  python ../../mug.py select
  python ../../mug.py fetch
  python ../../mug.py prepare
)
```

For each model, run both schedules with the same prepared inputs. Increase the trainer’s index capacity to hold the larger class. To balance misses and false alarms, the export script maximizes the lower of the positive and negative recall rates on the validation split. It breaks ties by overall validation accuracy. Thresholds are searched in steps of 0.01. The longer schedule uses 18,000 updates with a lower learning rate and a later switch to quantized weights.

```sh
for target in cat mug; do (
  cd "work/$target"
  capacity=2000
  if [ "$target" = cat ]; then
    capacity=6000
  fi
  sed 's/ix\[2\]\[1000\]/ix[2]['"$capacity"']/' ../train.c > train-local.c
  clang -O3 -march=native -ffast-math train-local.c -lm -o train-local
  for seed in 301 511 701 911; do ./train-local val 10000 "$seed" .02 .3; done
  if [ "$target" = cat ]; then
    for seed in 1103 1411; do ./train-local val 10000 "$seed" .02 .3; done
  fi
  mkdir -p long
  (
    cd long
    ln -sf ../hd.bin ../clean.bin ../aug.bin .
    for seed in 301 511 701 911; do ../train-local val 18000 "$seed" .013 .55; done
  )
  python ../../export.py "$target"
); done
```

The resulting `cat.json` and `mug.json` contain the model settings and printable weights. Their corresponding `.npy` files contain the 450 quantized weights before packing.

## Food & drink

The four-class CNN shares the first 432 weights across all labels. Four final filters add 18 weights each. [food.c](food.c) adapts the [tiny-curry trainer](https://github.com/mattn/tiny-curry/blob/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c) under its [MIT license](tiny-curry.LICENSE.txt). It trains all five layers with class-balanced batches, quantization-aware training and cross-entropy. TensorQR packs the 504 weights into 252 bytes and uses the highest of four scores. The web QR contains the complete model.

### Data and credits

- The [UEC FOOD 256 dataset](https://www.kaggle.com/datasets/coderlaviru/uecfood256) from the University of Electro-Communications supplies beef curry (6), cutlet curry (83), beef bowl (92) and ramen noodle (23). We combine the two curry categories. See [Kawano and Yanai, Automatic Expansion of a Food Image Dataset Leveraging Existing Categories with Domain Adaptation](https://mm.cs.uec.ac.jp/e/pub/conf14/140912kawano_0.pdf).
- The 157 cappuccino photos come from [Cups of cappuccino](https://commons.wikimedia.org/wiki/Category:Cups_of_cappuccino) and [Cappuccino](https://commons.wikimedia.org/wiki/Category:Cappuccino) on Wikimedia Commons. The [photo manifest](cappuccino.csv) lists the photographer, license, source page, thumbnail URL and SHA-256 digest for each file. No training photos are included here.

We keep UEC images where the largest annotated box for the selected category covers at least one fifth of the image. Before splitting, we remove near-duplicate center crops, including matches to the app's example photos. The preparation script compares 16 × 16 RGB thumbnails and skips a photo if the mean squared pixel difference is below 100. This check may miss different views of the same dish.

| Class | Training | Validation | Test | Correct on test |
| --- | ---: | ---: | ---: | ---: |
| Curry | 284 | 25 | 40 | 28 |
| Beef bowl | 102 | 18 | 29 | 15 |
| Cappuccino | 107 | 19 | 31 | 23 |
| Ramen | 252 | 25 | 40 | 26 |
| **Total** | **745** | **87** | **140** | **92** |

We trained 16 candidates. We required the model to recognize all six relevant app examples, then ranked qualifying candidates by average per-class validation accuracy. Only seed 101 met the example requirement. The example photos were part of selection, so their results do not measure generalization.

After selection, we encoded and decoded the model and ran the web predictor on the separate test set. It got 92 of 140 photos right (65.7%). The test used 480 × 480 center crops averaged down to 32 × 32. These results cover the four categories and the sources above. In particular, the cappuccino photos come from a different source than the other classes. The classifier always picks a label, even when the photo shows something else.

### Reproduce the model

Run the following commands in the `training` directory with Python 3.11, Clang and Node.js. Place the four folders from UEC FOOD 256 release 1.1 under `work/food/UECFOOD256/`, including their `bb_info.txt` files. Save the 330-pixel JPEG thumbnails from the manifest's `url` column as `work/food/cappuccino/<filename>`. The script checks their digests. If a thumbnail has changed, consult its file history on Commons.

```sh
set -e
python3 -m venv .venv
. .venv/bin/activate
python -m pip install numpy==2.4.6 pillow==13.0.0
cd work/food
python ../../food.py
clang -O3 -march=native -ffast-math -Wall -Wextra ../../food.c -lm -o train4
set -- 101 151 201 222 301 333 401 444 501 511 555 601 701 801 901 911
for seed in "$@"; do ./train4 "$seed" 11000 "weights-$seed.bin"; done
node ../../food-export.mjs "$@"
```

Each training image produces 24 views using the center crop and variations in position, framing, reflection, exposure and color. The four classes are equally represented in every batch. The export script writes `food.json` using the same encoder as Create QR. Floating-point differences across compilers and processors can change the weights. If no candidate reproduces all six examples, the export script reports that before evaluating the test set.

## MobileNetV3 Small

Train a single target or a choice of two to four labels on your own computer. The app and [training script](mobile.py) use the same [MobileNetV3 Small model](https://huggingface.co/litert-community/MediaPipe-ImageEmbedder-MobileNet-V3-Small). The exported JSON contains the trained 2-bit classifier and its settings. Your photos stay local.

From the repository's `training` directory, set up a Python 3.11 environment. These versions were tested on Apple Silicon.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install numpy==2.4.6 pillow==13.0.0 ai-edge-litert==2.5.0
```

### Train your own classifier

Put JPEG, PNG or WebP photos in a folder for each label. Use at least three unique photos per label so each split gets an example. For a meaningful test, include many more photos across different lighting, backgrounds and angles. Remove near duplicates such as consecutive video frames before splitting.

To choose among three fruits, put the photos in `work/fruits/Apple/`, `work/fruits/Banana/` and `work/fruits/Orange/`, then run

```sh
python mobile.py work/fruits --name Fruits --output work/fruits.json
```

The app always picks one label in this mode. You can add a fourth folder called `Other` with examples outside those categories.

For a yes/no decision, use exactly two folders. Put apple photos in `work/target/Apple/` and examples of everything else in `work/target/Other/`. The target must match a folder name.

```sh
python mobile.py work/target --target Apple --maybe-threshold -0.1 --output work/apple.json
```

The default positive threshold is 0. Use `--threshold` to change it. The example shows “Apple” above 0, “maybe Apple” above −0.1 through 0, and “not Apple” otherwise. Omit `--maybe-threshold` to disable Maybe. Scores are specific to each trained model.

Open [TensorQR](https://kantoyamamoto.github.io/TensorQR/), select **More (…) → Create QR → MobileNetV3**, and load the JSON file. Keep the labels in their exported order. Create the QR and try it on fresh photos before sharing.

### How training works

The script checks for byte-identical files, shuffles each class with a fixed seed and reserves about one fifth each for validation and testing. It uses a 480 × 480 center crop resized to 224 × 224 RGB with values in [0, 1]. The frozen model produces 1,024 features, normalized to unit length. Class-balanced ridge regression fits a linear classifier. The script chooses the regularization strength by mean recall across labels on the validation set after quantization, breaking ties by total correct predictions. The test score counts yes/no decisions before Maybe is applied. A separate count shows how often Maybe would appear.

For multiple choices, each row predicts a score relative to the last label, whose score is zero. A single target uses one row for the positive score relative to the negative class. Each row contains 256 bytes of packed weights, one float32 scale and one float32 bias. Four 2-bit codes share a byte, most significant first. Each coefficient equals `(code − 1.5) × scale`. The JSON carries the packed bytes as Base64. Create QR converts this file to the binary TQR4 format.

### Reproduce Food & drink with MobileNetV3

Prepare the original images under `work/food` as described in [Food & drink](#food--drink). The script uses the same training, validation and test photos as the Tiny CNN. It reads the original files directly, so you can skip the Tiny CNN build.

```sh
python mobile.py --food --output work/food/mobile.json
```

The exported classifier correctly labeled 132 of 140 test photos (94.3%) after QR encoding and decoding, with 38/40 curry, 29/29 beef bowl, 30/31 cappuccino and 35/40 ramen. We extracted the features with LiteRT on a Mac and evaluated the decoded weights with the app's JavaScript predictor. We also decoded and resized the same original photos in each browser and ran the app’s LiteRT.js worker. Chrome got 132/140 (94.3%) and WebKit got 130/140 (92.9%). These tests cover only the four classes above. Camera conditions and differences in resizing may change the results.
