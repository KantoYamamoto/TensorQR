// Train the 64-parameter inspection CNN. Only train and validation crops enter
// this program. Select the threshold and the quantized checkpoint on validation.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <random>
#include <stdexcept>
#include <string>
#include <vector>

using namespace std;
using Weights = array<float, 64>;
using Plane = array<float, 1024>;
using Dataset = array<vector<Plane>, 2>;
using Patch = array<float, 10>;
mt19937 rng(734);

Dataset load(string path) {
    Dataset data;
    ifstream stream(path, ios::binary);
    unsigned char buf[3073];
    while (stream.read((char *)buf, sizeof buf)) {
        if (buf[0] > 1) throw runtime_error("Invalid label");
        Plane image;
        for (int i = 0; i < 1024; ++i) {
            auto p = buf + 1 + 3*i;
            image[i] = ((p[0] + 2*p[1] + p[2]) >> 2) - 128;
        }
        data[buf[0]].push_back(image);
    }
    if (!stream.eof() || stream.gcount() || data[0].empty() || data[1].empty())
        throw runtime_error("Expected both classes in " + path);
    return data;
}

Plane augment(const Plane &p) {
    Plane result;
    int flip = rng() % 8;
    float contrast = (85 + rng() % 31) / 100.f;
    float bias = int(rng() % 25) - 12;
    for (int y = 0; y < 32; y++) for (int x = 0; x < 32; x++) {
        int a = flip & 1 ? 31-x : x, b = flip & 2 ? 31-y : y;
        result[32*y+x] = clamp(contrast*p[flip & 4 ? 32*a+b : 32*b+a]+bias, -128.f, 127.f);
    }
    return result;
}

float quantize(float x) { return roundf(32*x)/32; }

struct Cell {
    Patch input[4];
    int argmax[4];
    float conv[4]{}, mix[3];
};

// Each 2x2 group of valid convolution outputs yields four max-pooled
// activations, followed by a learned 1x1 convolution with three outputs.
float forward(const Plane &p, const Weights &w, bool quantized, Cell *cells, int *peak) {
    float sums[9]{};
    for (int i = 0; i < 225; i++) {
        Cell &c = cells[i];
        int y = i / 15, x = i % 15;
        for (int j = 0; j < 4; j++) {
            int pos = (2*y+1+j/2)*32 + 2*x+1+j%2;
            auto &u = c.input[j];
            // Eight differences against the center and one brightness term.
            for (int a = 0; a < 9; a++)
                u[a] = (p[pos+(a/3-1)*32+a%3-1]-p[pos])/16;
            u[4] = p[pos]/64;
            u[9] = 1;
            for (int k = 0; k < 4; k++) {
                float z = 0;
                for (int t = 0; t < 10; t++) z += u[t]*w[k*10+t];
                if (z > c.conv[k]) {
                    c.conv[k] = z;
                    c.argmax[k] = j;
                }
            }
        }
        for (float &v : c.conv) v = min(6.f, quantized ? quantize(v) : v);
        bool center = abs(x-7) < 3 && abs(y-7) < 3;
        for (int k = 0; k < 3; k++) {
            float v = w[44+5*k];
            for (int t = 0; t < 4; ++t) v += w[40+5*k+t]*c.conv[t];
            v = clamp(quantized ? quantize(v) : v, 0.f, 6.f);
            c.mix[k] = v;
            sums[k] += v;
            if (center) sums[3+k] += v;
            if (v > sums[6+k]) {
                sums[6+k] = v;
                peak[k] = i;
            }
        }
    }
    float value = 0;
    for (int j = 0; j < 9; ++j) {
        sums[j] /= j < 3 ? 225 : j < 6 ? 25 : 1;
        value += sums[j]*w[55+j];
    }
    return value;
}

float trainOne(const Plane &p, bool label, const Weights &w, bool quantized, float bias, Weights &grad) {
    Cell cells[225];
    int peak[3]{};
    float logit = forward(p, w, quantized, cells, peak) + bias;
    float delta = 1.f/(1+expf(-logit)) - label;
    for (int i = 0; i < 225; ++i) {
        Cell &c = cells[i];
        bool center = abs(i/15-7) < 3 && abs(i%15-7) < 3;
        float d[4]{};
        for (int k = 0; k < 3; ++k) {
            float a = delta/225, b = center ? delta/25 : 0, m = i == peak[k] ? delta : 0;
            grad[55+k] += a*c.mix[k];
            grad[58+k] += b*c.mix[k];
            grad[61+k] += m*c.mix[k];
            if (c.mix[k] <= 0 || c.mix[k] >= 6) continue;
            float e = a*w[55+k] + b*w[58+k] + m*w[61+k];
            grad[44+5*k] += e;
            for (int j = 0; j < 4; ++j) {
                grad[40+5*k+j] += e*c.conv[j];
                d[j] += e*w[40+5*k+j];
            }
        }
        for (int j = 0; j < 4; ++j) {
            if (c.conv[j] <= 0 || c.conv[j] >= 6) continue;
            for (int t = 0; t < 10; t++)
                grad[10*j+t] += d[j]*c.input[c.argmax[j]][t];
        }
    }
    return delta;
}

struct Model {
    Weights w;
    int cut;
    double quality;
};

Model validate(const Dataset &data, const Weights &w) {
    vector<pair<int,int>> scores;
    for (int label : {0,1}) for (auto &p : data[label]) {
        Cell cells[225];
        int peak[3]{};
        float value = forward(p, w, true, cells, peak);
        scores.emplace_back(int(ceil(value*64)), label);
    }
    sort(scores.begin(), scores.end());
    double a = data[0].size(), b = data[1].size();
    int tn = 0, tp = int(b);
    Model best{w,0,0};
    for (size_t i = 0; i+1 < scores.size(); ++i) {
        if (scores[i].second) --tp;
        else ++tn;
        if (scores[i].first == scores[i+1].first) continue;
        double quality = .5*(tn/a + tp/b) - .1*abs(tn/a - tp/b);
        if (quality > best.quality)
            best = {w,(scores[i].first + scores[i+1].first - 1) >> 1,quality};
    }
    return best;
}

int main(int argc, char **argv) {
    if (argc != 5) throw runtime_error("Expected data directory, label, steps, output.bin");
    auto fit = load(string(argv[1]) + "/train32.bin");
    auto val = load(string(argv[1]) + "/val32.bin");
    string name = argv[2];
    int steps = stoi(argv[3]);
    if (name.empty() || name.size() > 10 || steps < 100) throw runtime_error("Invalid name or steps");
    Weights w{};
    normal_distribution<float> normal(0, .22);
    for (float &v : w) v = normal(rng);
    float bias = 0, first[65]{}, second[65]{};
    Model best{};
    for (int step = 1; step <= steps; ++step) {
        Weights q = w, grad{};
        bool quantized = step > steps/2;
        if (quantized) for (float &v : q) v = quantize(v);
        float db = 0;
        for (int i = 0; i < 32; i++) {
            auto &group = fit[i%2];
            db += trainOne(augment(group[rng()%group.size()]), i%2, q, quantized, bias, grad);
        }
        float rate = step < steps/2 ? .009f : step < steps*4/5 ? .003f : .001f;
        for (int j = 0; j < 65; j++) {
            float g = (j == 64 ? db : grad[j])/32;
            first[j] = .9f*first[j]+.1f*g;
            second[j] = .999f*second[j]+.001f*g*g;
            float change = rate*first[j]/(sqrtf(second[j]) + 1.e-7f);
            if (j == 64) bias -= change;
            else w[j] = clamp(w[j]-change, -3.96f, 3.96f);
        }
        if (step % (steps / 10) == 0) {
            for (int j=0; j<64; ++j) q[j] = quantize(w[j]);
            Model model = validate(val,q);
            printf("%s %d validation objective %.5f cut %d\n",name.c_str(),step,model.quality,model.cut);
            fflush(stdout);
            if (model.quality > best.quality) best = model;
        }
    }
    ofstream out(argv[4], ios::binary);
    out.put('R').put(0).put(char(name.size())) << name;
    out.put(char(best.cut)).put(char(best.cut>>8)).put(char(0xc1));
    for (float v : best.w) out.put(char(lroundf(v*32)));
    return out ? 0 : 1;
}
