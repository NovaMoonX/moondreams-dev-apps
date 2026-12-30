# waybi-picture

One picture of Waybi's own screen, for a problem report (`src/reports/`). `takeScreenPicture()` saves a JPEG in the phone's cache, 1600 px on its long side, and answers its address.

It is Waybi's own, not `react-native-view-shot`, because of the map. On Android MapLibre draws on a surface under the app's window. That library draws the window first and each surface after it, so in a picture of the map tab the map covered the buttons, the pins and the sheet, which are what a report is most often about. `ScreenPicture.kt` copies the surfaces first and lays the window over them. On iOS the window is drawn as it is.

It can only picture Waybi: never another app, the notification shade or the keyboard.
