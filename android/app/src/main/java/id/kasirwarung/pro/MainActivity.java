package id.kasirwarung.pro;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(KasirNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (bridge == null || bridge.getWebView() == null) {
                        finish();
                        return;
                    }
                    bridge.getWebView().evaluateJavascript(
                        "(function(){ return typeof window.__kwHandleAndroidBack === 'function' ? window.__kwHandleAndroidBack() : 'exit'; })()",
                        value -> {
                            if (value == null || !value.contains("handled")) {
                                finish();
                            }
                        }
                    );
                }
            }
        );
    }
}
