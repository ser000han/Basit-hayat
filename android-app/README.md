# Kalkan VPN — Bağımsız Android APK

Bu klasör, Android'in yerleşik `VpnService` altyapısını kullanan tamamen bağımsız **Kalkan VPN** Android uygulamasını içerir. Herhangi bir üçüncü taraf VPN SDK'sı veya marka adı içermez.

## Öne çıkan özellikler
- Varsayılan olarak boş başlayan beyaz liste (**hiçbir alan adına izin verilmez**)
- **10.000 satır FIFO** kara liste (ilk giren ilk çıkar) ve tek dokunuşla **Tüm Kayıtları Sil**
- Aynı alan adlarını bozmadan gruplayan **Bu ağa gelen farklı alan adları** görünümü
- Her **Beyaz listeye taşı** işleminde zorunlu **"Emin misiniz?"** onayı, varsayılan tam eşleşme, **Kalıcı / 15 dk / 1 sa / 24 sa** süre seçimi ve isteğe bağlı gerekçe/not
- Cihazda yüklü **herhangi bir uygulamayı** `addDisallowedApplication` ile gerçek olarak VPN dışında tutma
- Kuralları silmeden tüm IPv4/IPv6 trafiğini kesen **Geçici Tam Kilit** modu
- **Karar Geçmişi** ve tam JSON yedekleme / geri yükleme

## APK nasıl indirilir? (Android Studio gerekmez)
1. Bu projeyi GitHub'a aktarın.
2. GitHub deponuzda **Actions** sekmesini açın (**Kalkan VPN Android APK** iş akışı otomatik çalışır).
3. Derleme tamamlandığında (yaklaşık 2-3 dakika) **Artifacts** bölümünden **`KalkanVPN-APK`** dosyasını indirin, zip içinden çıkan `app-debug.apk` dosyasını Android cihazınıza kurun.

> **Teknik not:** Normal modda Kalkan VPN, harici C/native kitaplık gerektirmeden tüm DNS alan adı sorgularını varsayılan olarak engeller ve yalnızca beyaz listenizdekileri üst DNS sunucusuna iletir. **Tam Kilit** modunda ise tüm IPv4 ve IPv6 paketleri doğrudan kesilir.
