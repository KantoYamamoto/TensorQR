// Host trainer for the shared center strip. Fit each task independently.
#include "../inspection-fit.h"

using namespace std;
using Fit = inspection::Logistic<2>;

int main(int argc, char **argv) {
    if (argc != 3) throw runtime_error("Usage: fit Crack train32.bin > model.bin");
    string target(argv[1]);
    if (target != "Crack" && target != "Hex bolt") throw runtime_error("Unknown target");
    ifstream stream(argv[2], ios::binary);
    unsigned char bytes[3073];
    Fit::Data train;
    while (stream.read(reinterpret_cast<char *>(bytes), sizeof bytes)) {
        if (bytes[0] > 1) throw runtime_error("Expected a binary label");
        Fit::Row row{{}, bytes[0]};
        const unsigned char *rgb = bytes + 1;
        for (int i = 10*32; i < 22*32 - 3; ++i) {
            int blue = rgb[3*i + 2];
            row.x[0] += 2*blue - rgb[3*i];
            if (blue - rgb[3*(i + 3) + 2] > 44) row.x[1] += 256;
        }
        row.x.back() = 1;
        train.push_back(row);
    }
    if (!stream.eof() || stream.gcount() || train.empty()) throw runtime_error("Invalid training data");
    auto params = Fit::quantize(train, 8192, 128);
    return printf("%c%c%c%c", target == "Crack" ? 'V' : 'W', params.cut,
                  params.weights[0], params.weights[1]) != 4;
}
