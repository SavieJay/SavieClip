# Caption fonts

Every font here was checked to include the letters Yoruba, Igbo and Hausa need
(ẹ ọ ṣ with tone marks, ị ụ ṅ, ɓ ɗ ƙ ƴ). Fonts without them (Poppins, Bebas Neue,
Archivo Black) were left out on purpose: captions would show blank boxes.

All are SIL Open Font License 1.1, from github.com/google/fonts (licences in `licenses/`).
Inter, Montserrat and Noto Sans are distributed as variable fonts; the files here are
static instances made with fontTools (Inter wght 800 opsz 32, Montserrat wght 800,
Noto Sans wght 700), because libass does not pick weights from variable fonts.
Each file is given its own family name so captions select it unambiguously.
