// Host-side driver for a single model. Dataset records are 1 label + 3072 pixels.
#include <stdio.h>
#include <stdlib.h>

int tq_predict(const unsigned char *, unsigned, const unsigned char *);

int main(void) {
    unsigned char rgb[3072];
    int n = getchar();
    if (n <= 0) return 2;
    unsigned char *model = malloc(n);
    if (!model || fread(model, 1, n, stdin) != (unsigned)n) return 2;
    if (tq_predict(NULL, n, rgb) != -1 || tq_predict(model, n, NULL) != -1) return 3;
    while (getchar() != EOF) {
        if (fread(rgb, 1, sizeof(rgb), stdin) != sizeof(rgb)) return 2;
        int c = tq_predict(model, n, rgb);
        if (c < 0 || c > 3) return 4;
        putchar(c);
    }
    free(model);
    return 0;
}
