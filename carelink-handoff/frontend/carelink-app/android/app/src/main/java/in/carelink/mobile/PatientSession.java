package in.carelink.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** Only the packaged patient screen can use this bridge. Never return a password or cookie to JS. */
public final class PatientSession {
    private static final String ORIGIN=HospitalConfig.ORIGIN;
    private static final String COOKIE="__Host-carelink_patient=";
    private static final String ALIAS="CareLink.Patient.Login.v1";
    private static final String STORE="AndroidKeyStore";
    private static final Object LOCK=new Object();
    private static final ExecutorService NETWORK=Executors.newSingleThreadExecutor();
    private static long revision;
    private final SharedPreferences prefs;
    private final WebView screen;
    private volatile boolean closed;

    PatientSession(WebView screen){
        this.screen=screen;
        prefs=screen.getContext().getApplicationContext().getSharedPreferences("patient_login",Context.MODE_PRIVATE);
    }
    void close(){closed=true;}

    private static KeyStore keys() throws Exception {
        KeyStore store=KeyStore.getInstance(STORE);
        store.load(null);
        return store;
    }
    private static SecretKey key(boolean create) throws Exception {
        SecretKey current=(SecretKey)keys().getKey(ALIAS,null);
        if(current!=null||!create)return current;
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,STORE);
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private static Cipher cipher(int mode, SecretKey key, byte[] iv) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        if(mode==Cipher.ENCRYPT_MODE)cipher.init(mode,key);
        else cipher.init(mode,key,new GCMParameterSpec(128,iv));
        cipher.updateAAD(ORIGIN.getBytes(StandardCharsets.UTF_8));
        return cipher;
    }
    private JSONObject read() throws Exception {
        byte[] iv=Base64.decode(prefs.getString("iv",""),Base64.NO_WRAP);
        byte[] data=Base64.decode(prefs.getString("sealed",""),Base64.NO_WRAP);
        byte[] clear=cipher(Cipher.DECRYPT_MODE,key(false),iv).doFinal(data);
        try{return new JSONObject(new String(clear,StandardCharsets.UTF_8));}
        finally{Arrays.fill(clear,(byte)0);}
    }
    @JavascriptInterface public boolean remembered(){
        synchronized(LOCK){return !closed&&prefs.contains("sealed");}
    }
    @JavascriptInterface public boolean matches(String id){
        synchronized(LOCK){
            try{return !closed&&read().getString("id").equals(id);}
            catch(Exception e){return false;}
        }
    }
    @JavascriptInterface public boolean remember(String id,String username,String password){
        synchronized(LOCK){
            if(closed||id==null||id.isEmpty()||username==null||username.isEmpty()||password==null||password.isEmpty())return false;
            revision++;
            try{
                Cipher enc=cipher(Cipher.ENCRYPT_MODE,key(true),null);
                byte[] clear=new JSONObject().put("id",id).put("username",username).put("password",password)
                    .put("issued",System.currentTimeMillis()).toString().getBytes(StandardCharsets.UTF_8);
                byte[] sealed;
                try{sealed=enc.doFinal(clear);}finally{Arrays.fill(clear,(byte)0);}
                boolean saved=prefs.edit().clear().putString("iv",Base64.encodeToString(enc.getIV(),Base64.NO_WRAP))
                    .putString("sealed",Base64.encodeToString(sealed,Base64.NO_WRAP)).commit();
                if(saved&&matches(id)){
                    CookieManager.getInstance().flush();
                    return true;
                }
            }catch(Exception ignored){}
            erase();
            return false;
        }
    }
    private void erase(){
        revision++;
        prefs.edit().clear().commit();
        try{keys().deleteEntry(ALIAS);}catch(Exception ignored){}
    }
    private static String cookie(){
        String raw=CookieManager.getInstance().getCookie(ORIGIN+"/api/patient/me");
        if(raw!=null)for(String item:raw.split(";")){
            String part=item.trim();
            if(part.matches(COOKIE+"[a-f0-9]{64}"))return part;
        }
        return null;
    }
    @JavascriptInterface public void forget(){
        synchronized(LOCK){
            if(closed)return;
            erase();
            String old=cookie();
            CookieManager cookies=CookieManager.getInstance();
            cookies.setCookie(ORIGIN+"/",COOKIE+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0");
            cookies.flush();
            // Local sign-out is complete even without connectivity.
            if(old!=null)NETWORK.execute(()->{
                HttpsURLConnection connection=null;
                try{connection=post("logout","{}",old);connection.getResponseCode();}
                catch(Exception ignored){}
                finally{if(connection!=null)connection.disconnect();}
            });
        }
    }
    private static HttpsURLConnection post(String action,String body,String session) throws Exception {
        HttpsURLConnection c=(HttpsURLConnection)new URL(ORIGIN+"/api/patient/"+action).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(10000);c.setReadTimeout(15000);
        c.setRequestMethod("POST");c.setDoOutput(true);
        c.setRequestProperty("Origin",ORIGIN);
        c.setRequestProperty("Content-Type","application/json");
        c.setRequestProperty("X-CareLink-Client","patient");
        if(session!=null)c.setRequestProperty("Cookie",session);
        byte[] bytes=body.getBytes(StandardCharsets.UTF_8);
        try(OutputStream out=c.getOutputStream()){out.write(bytes);}
        catch(Exception e){c.disconnect();throw e;}
        finally{Arrays.fill(bytes,(byte)0);}
        return c;
    }
    @JavascriptInterface public void renew(){
        final long expected;
        synchronized(LOCK){expected=revision;}
        NETWORK.execute(()->{
            int result=renewLogin(expected);
            screen.post(()->{
                if(!closed)screen.evaluateJavascript("window.dispatchEvent(new CustomEvent('carelink-renewed',{detail:"+result+"}))",null);
            });
        });
    }
    private int renewLogin(long expected){
        JSONObject login;
        synchronized(LOCK){
            if(closed||revision!=expected)return 409;
            try{login=read();}catch(Exception e){return 401;}
            // A rejected, unexpired cookie can mean account revocation. Require manual sign-in.
            long age=System.currentTimeMillis()-login.optLong("issued");
            if(cookie()!=null&&age<28740000L)return 401;
        }
        HttpsURLConnection c=null;
        try{
            String username=login.getString("username"),password=login.getString("password");
            c=post("login",new JSONObject().put("username",username).put("password",password).toString(),null);
            int status=c.getResponseCode();
            if(status!=200)return status;
            String token=null;
            for(var header:c.getHeaderFields().entrySet()){
                if(!"Set-Cookie".equalsIgnoreCase(header.getKey()))continue;
                for(String field:header.getValue()){
                    if(field.startsWith(COOKIE)&&field.split(";",2)[0].matches(COOKIE+"[a-f0-9]{64}"))token=field;
                }
            }
            if(token==null)return 503;
            synchronized(LOCK){
                if(closed||revision!=expected)return 409;
                CookieManager cookies=CookieManager.getInstance();
                cookies.setCookie(ORIGIN+"/",token);
                cookies.flush();
                if(!token.split(";",2)[0].equals(cookie()))return 503;
                return remember(login.getString("id"),username,password)?200:401;
            }
        }catch(Exception e){return 503;}
        finally{if(c!=null)c.disconnect();}
    }
}
