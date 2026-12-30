# ホットドッグ判定を学習する

[Divam Gupta さんの398バイト版](https://x.com/divamgupta/status/2137780964273316250)と同じ構造を使い、TensorQR 用に重みをゼロから学習しました。元投稿の重みは収録していません。カレー版の [mattn/tiny-curry の学習器](https://github.com/mattn/tiny-curry/blob/7cbb037abae69e248e684db034191193d70b2ab2/train/train.c)（Yasuhiro Matsumoto、[MITライセンス](tiny-curry.LICENSE.txt)）を使います。

データは [Dive into Deep Learning「Hot Dog Recognition」](https://d2l.ai/chapter_computer-vision/fine-tuning.html#hot-dog-recognition) の hotdog.zip です。訓練用2,000枚、テスト用800枚は提供元の分割どおりです。ほかの料理をホットドッグと誤判定することが多かったため、[Dan Becker「Hot Dog - Not Hot Dog」](https://www.kaggle.com/datasets/dansbecker/hot-dog-not-hot-dog) から訓練用の「その他」249枚を加えました。元データは [Bossard ほか、Food-101、ECCV 2014](https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/) です。学習用写真は同梱していません。Webアプリの見本写真を追加学習に使っていません。

このフォルダで実行します。必要な作業用ディスクは約600 MBです。ダウンロードした画像と学習結果は work ディレクトリに保存されます。環境は Apple Silicon、Apple clang 21、Python 3.11.18、NumPy 2.4.6、Pillow 13.0.0 です。CPUやコンパイラによって浮動小数点演算に差が出るため、他の環境では同じ重みになるとは限りません。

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

訓練画像ごとに中央切り抜きと15種類の変形を準備し、左右反転、拡大、色の変化を加えます。負例の16通りのうち6通りは追加の料理写真の切り抜きで置き換えます。教師モデルは使わず、元のラベルで学習します。4つの乱数シードから D2L の訓練用画像での正解数が最多のものを選び、しきい値も同じ訓練用画像だけで0.01刻みで調整します。出力は hotdog.json と hotdog.npy です。

採用したモデルはシード301、しきい値−0.01。テスト画像を直接32ピクセル角に縮小すると681/800枚、Web版の入力に近づけるため中央を480ピクセル角に切り出してから32ピクセル角に平均縮小すると680/800枚の正解でした。後者の内訳はホットドッグ352/400枚、その他328/400枚です。追加学習後も、撮影条件や料理の色によってカレーをホットドッグと誤判定することがあります。実際のブラウザでの精度を示す数字ではありません。
