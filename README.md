# Модели INvisioo

Все цифры и графики — в ноутбуке `INvisioo_ML2.ipynb` (проект Machine Learning 2) и `INvisioo_Vosk.ipynb` (речь).
Датасет: наш Roboflow без копий с изменённым цветом (train 895, valid 229, test 115) + 55 фото из отзывов Алматы.
Аугментация лёгкая и без смены цвета: отражение, поворот ±10°, приближение, лёгкое размытие.
Дисбаланс классов: редкие классы чаще попадают в обучение (взвешенная выборка, у YOLO — повтор фото до 2 раз) и pos_weight в loss.

## Фото: каждую модель видно на сайте

| Модель | Тип | Файлы | mAP «есть на фото», тест |
| --- | --- | --- | --- |
| LogReg | классический ML | `invisioo-photo-models.json` (веса) | 0,552 |
| SVM | классический ML | `invisioo-photo-models.json` | 0,544 |
| Random Forest | классический ML | `invisioo-rf.bin` | 0,693 |
| XGBoost | классический ML | `invisioo-xgb.bin` | 0,724 |
| ResNet-50 + LogReg | мостик | `invisioo-resnet50.onnx.part0/1` + веса в json | 0,897 |
| Своя CNN с нуля | нейросеть | `invisioo-cnn.onnx` | 0,655 |
| ResNet-18 дообученная | нейросеть | `invisioo-resnet18.onnx` | 0,920 |
| EfficientNet-B0 дообученная | нейросеть | `invisioo-effnet.onnx` | 0,911 |
| YOLO11n (без цветовой аугментации) | детектор | `invisioo-yolo.onnx` | 0,885 |
| RT-DETRv2 | детектор | `invisioo-rtdetr.onnx` | 0,822 |
| YOLO11n-seg (маски от SAM) | сегментация | `invisioo-seg.onnx` | 0,791 |
| **Итог: YOLO11n + YOLO11s + RT-DETRv2** | объединение | + `invisioo-yolo-s.onnx` | **0,920** |

Классические модели считают признаки HOG + LBP + цвет HSV (`lib/classicFeatures.ts`, точь-в-точь как в ноутбуке).
Пороги каждой модели — в `invisioo-photo-models.json`, подобраны на valid.

## Текст отзыва

| Модель | Тип | Файлы | F1 |
| --- | --- | --- | --- |
| TF-IDF + LogReg | классический ML | `invisioo-tfidf.json`, `invisioo-tfidf-logreg.bin` | 0,849 |
| rubert-tiny2 дообученная | нейросеть (итог) | `invisioo-text.onnx`, `invisioo-text-vocab.txt` | 0,899 |

## Речь

Whisper base — в браузере. Vosk small-ru (alphacep, Zipformer2) + наш словарь (`vosk/hotwords.txt`) — на сервере, запись не сохраняется.
WER: FLEURS 0,111 (Whisper base 0,199), Golos crowd 0,040 (0,468), Golos farfield 0,083 (0,613).

GitHub не принимает файлы больше 25 МБ, поэтому большие модели лежат кусками `.part0`, `.part1` — сайт склеивает их сам.
