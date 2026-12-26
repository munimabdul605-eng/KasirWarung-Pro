package id.tera.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(
    name = "KasirNative",
    permissions = {
        @Permission(
            alias = "bluetooth",
            strings = { Manifest.permission.BLUETOOTH_CONNECT }
        )
    }
)
public class KasirNativePlugin extends Plugin {

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final String DEVICE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    @PluginMethod
    public void getDeviceFingerprint(PluginCall call) {
        JSObject out = new JSObject();
        try {
            String androidId = Settings.Secure.getString(
                getContext().getContentResolver(),
                Settings.Secure.ANDROID_ID
            );
            if (androidId == null || androidId.trim().isEmpty()) {
                out.put("deviceId", "");
                call.resolve(out);
                return;
            }
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(("tera-device-v1:" + androidId.trim()).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder("TR-");
            for (int i = 0; i < 8; i++) {
                int idx = (digest[i] & 0xFF) % DEVICE_ALPHABET.length();
                sb.append(DEVICE_ALPHABET.charAt(idx));
            }
            out.put("deviceId", sb.toString());
            call.resolve(out);
        } catch (Exception e) {
            out.put("deviceId", "");
            call.resolve(out);
        }
    }

    @PluginMethod
    public void printWebView(PluginCall call) {
        final String jobName = call.getString("jobName", "Struk Tera");
        if (getActivity() == null) {
            call.reject("Aktivitas Android tidak tersedia.");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (webView == null || printManager == null) {
                    call.reject("Layanan cetak Android tidak tersedia.");
                    return;
                }

                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                PrintAttributes attributes = new PrintAttributes.Builder()
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .build();
                printManager.print(jobName, adapter, attributes);
                call.resolve();
            } catch (Exception ex) {
                call.reject("Gagal membuka dialog cetak: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String rawFilename = call.getString("filename", "export.txt");
        String safeName = sanitizeFilename(rawFilename);
        String content = call.getString("content", "");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        byte[] data = content.getBytes(StandardCharsets.UTF_8);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("Gagal membuat file di folder Download.");
                    return;
                }

                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        call.reject("Gagal menulis file ke folder Download.");
                        return;
                    }
                    out.write(data);
                    out.flush();
                }

                JSObject ret = new JSObject();
                ret.put("path", "Download/" + safeName);
                ret.put("shared", false);
                call.resolve(ret);
                return;
            }

            File outFile = new File(getContext().getCacheDir(), safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(data);
                fos.flush();
            }

            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                outFile
            );
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(mimeType);
            sendIntent.putExtra(Intent.EXTRA_STREAM, uri);
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(sendIntent, safeName);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("path", safeName);
            ret.put("shared", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Gagal menyimpan file: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void shareText(PluginCall call) {
        String title = call.getString("title", "Struk KasirWarung");
        String text = call.getString("text", "");
        if (text == null || text.isEmpty()) {
            call.reject("Teks kosong.");
            return;
        }

        try {
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType("text/plain");
            sendIntent.putExtra(Intent.EXTRA_SUBJECT, title);
            sendIntent.putExtra(Intent.EXTRA_TEXT, text);
            Intent chooser = Intent.createChooser(sendIntent, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Gagal membagikan teks: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void listBluetoothPrinters(PluginCall call) {
        if (!hasBluetoothConnectPermission()) {
            requestPermissionForAlias("bluetooth", call, "handleBluetoothPermission");
            return;
        }
        doListBluetoothPrinters(call);
    }

    @PluginMethod
    public void printBluetoothEscPos(PluginCall call) {
        if (!hasBluetoothConnectPermission()) {
            requestPermissionForAlias("bluetooth", call, "handleBluetoothPermission");
            return;
        }
        doPrintBluetoothEscPos(call);
    }

    @PermissionCallback
    private void handleBluetoothPermission(PluginCall call) {
        if (!hasBluetoothConnectPermission()) {
            call.reject("Izin Bluetooth ditolak. Aktifkan izin Perangkat Sekitar di Pengaturan HP.");
            return;
        }
        if ("printBluetoothEscPos".equals(call.getMethodName())) {
            doPrintBluetoothEscPos(call);
        } else {
            doListBluetoothPrinters(call);
        }
    }

    @SuppressLint("MissingPermission")
    private void doListBluetoothPrinters(PluginCall call) {
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null) {
            call.reject("Perangkat ini tidak mendukung Bluetooth.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Aktifkan Bluetooth di HP terlebih dahulu.");
            return;
        }

        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        List<BluetoothDevice> list = new ArrayList<>();
        if (bonded != null) {
            list.addAll(bonded);
        }
        list.sort(Comparator.comparing(d -> safeDeviceName(d).toLowerCase(Locale.US)));

        JSArray devices = new JSArray();
        for (BluetoothDevice device : list) {
            JSObject obj = new JSObject();
            obj.put("name", safeDeviceName(device));
            obj.put("address", device.getAddress());
            devices.put(obj);
        }

        JSObject ret = new JSObject();
        ret.put("devices", devices);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    private void doPrintBluetoothEscPos(PluginCall call) {
        BluetoothAdapter adapter = getBluetoothAdapter();
        if (adapter == null) {
            call.reject("Perangkat ini tidak mendukung Bluetooth.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Aktifkan Bluetooth di HP terlebih dahulu.");
            return;
        }

        String dataBase64 = call.getString("dataBase64", "");
        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Data struk ESC/POS kosong.");
            return;
        }

        String targetAddress = call.getString("address", "");
        Set<BluetoothDevice> bonded = adapter.getBondedDevices();
        if (bonded == null || bonded.isEmpty()) {
            call.reject("Belum ada printer Bluetooth yang di-pair di Pengaturan HP.");
            return;
        }

        BluetoothDevice target = null;
        if (targetAddress != null && !targetAddress.trim().isEmpty()) {
            String cleanAddr = targetAddress.trim();
            for (BluetoothDevice d : bonded) {
                if (cleanAddr.equalsIgnoreCase(d.getAddress())) {
                    target = d;
                    break;
                }
            }
        } else if (bonded.size() == 1) {
            target = bonded.iterator().next();
        }

        if (target == null) {
            call.reject("Printer Bluetooth tidak ditemukan. Pilih ulang printer yang sudah di-pair.");
            return;
        }

        final BluetoothDevice printer = target;
        final byte[] payload;
        try {
            payload = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException ex) {
            call.reject("Format data ESC/POS tidak valid.");
            return;
        }

        new Thread(() -> {
            BluetoothSocket socket = null;
            try {
                try {
                    adapter.cancelDiscovery();
                } catch (Exception ignored) {}

                socket = printer.createRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();

                OutputStream os = socket.getOutputStream();
                for (int offset = 0; offset < payload.length; offset += 256) {
                    int len = Math.min(256, payload.length - offset);
                    os.write(payload, offset, len);
                }
                os.flush();
                Thread.sleep(250);

                JSObject ret = new JSObject();
                ret.put("deviceName", safeDeviceName(printer));
                ret.put("address", printer.getAddress());
                call.resolve(ret);
            } catch (Exception ex) {
                call.reject("Gagal cetak ke " + safeDeviceName(printer) + ": " + ex.getMessage());
            } finally {
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (IOException ignored) {}
                }
            }
        }).start();
    }

    private BluetoothAdapter getBluetoothAdapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager != null ? manager.getAdapter() : null;
    }

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        return (
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    @SuppressLint("MissingPermission")
    private static String safeDeviceName(BluetoothDevice device) {
        String name = device.getName();
        return (name == null || name.trim().isEmpty()) ? device.getAddress() : name.trim();
    }

    private static String sanitizeFilename(String raw) {
        if (raw == null) return "export.txt";
        String cleaned = raw.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]", "_").trim();
        return cleaned.isEmpty() ? "export.txt" : cleaned;
    }
}
