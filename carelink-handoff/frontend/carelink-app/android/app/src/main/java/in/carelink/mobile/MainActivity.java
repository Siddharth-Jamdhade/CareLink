package in.carelink.mobile;

import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

/** The signed APK supplies the UI. Patient requests use the configured hospital origin. */
public class MainActivity extends Activity {
    private WebView web;
    private String origin;
    private static final String PREFIX="/_carelink_android/";
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private Dialog viewer;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(getAssets().open("carelink/origin.txt"),"UTF-8"))){
            origin=reader.readLine();
            Uri uri=Uri.parse(origin);
            if(!"https".equals(uri.getScheme())||uri.getHost()==null||!origin.equals("https://"+uri.getHost()))throw new IOException();
        }catch(IOException e){finish();return;}
        FrameLayout frame=new FrameLayout(this);
        web=new WebView(this);
        frame.addView(web);
        frame.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i;
        });
        setContentView(frame);
        web.setBackgroundColor(Color.rgb(237,244,243));
        WebSettings s=web.getSettings();
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
                Uri u=req.getUrl();
                if(!sameHospital(u))return blocked();
                String path=u.getEncodedPath();
                if(path.startsWith(PREFIX)){
                    String file=path.substring(PREFIX.length());
                    String type;
                    switch(file){
                        case "index.html": type="text/html";break;
                        case "patient.js": type="application/javascript";break;
                        case "patient.css": type="text/css";break;
                        case "care-mother.webp":case "growth-v2.webp":type="image/webp";break;
                        case "growth-v2.bin":type="application/octet-stream";break;
                        default:return blocked();
                    }
                    try{return new WebResourceResponse(type,type.startsWith("text/")||file.endsWith(".js")?"UTF-8":null,getAssets().open("carelink/"+file));}
                    catch(IOException e){return blocked();}
                }
                if(!req.isForMainFrame()&&path.matches("/api/patient/(me|login|logout|password|acknowledge)"))return null;
                return blocked();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
                Uri u=req.getUrl();
                if(!req.isForMainFrame())return true;
                if(sameHospital(u)&&"/api/patient/file".equals(u.getEncodedPath())&&u.getQueryParameter("document")!=null){
                    openDocument(u);return true;
                }
                if(req.hasGesture())try{
                    if("https".equals(u.getScheme())&&"www.nhs.uk".equals(u.getEncodedAuthority()))
                        startActivity(new Intent(Intent.ACTION_VIEW,u));
                    else if("tel".equals(u.getScheme())&&u.getSchemeSpecificPart().matches("[+0-9]+"))
                        startActivity(new Intent(Intent.ACTION_DIAL,u));
                }catch(android.content.ActivityNotFoundException e){Toast.makeText(MainActivity.this,"No compatible app installed",Toast.LENGTH_SHORT).show();}
                return true;
            }
        });
        web.loadUrl(origin+PREFIX+"index.html");
    }
    private boolean sameHospital(Uri u){return "https".equals(u.getScheme())&&origin.equals("https://"+u.getEncodedAuthority());}
    private WebResourceResponse blocked(){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));}

    /** Keep authenticated originals inside the app. No cookies in URLs or external viewers. */
    private void openDocument(Uri u){
        if(viewer!=null)return;
        Dialog d=new Dialog(this,android.R.style.Theme_Material_Light_NoActionBar);
        viewer=d;
        d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout col=new LinearLayout(this);col.setOrientation(LinearLayout.VERTICAL);
        col.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(8,i.getSystemWindowInsetTop()+8,8,i.getSystemWindowInsetBottom()+8);return i;});
        ImageView image=new ImageView(this);image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        TextView caption=new TextView(this);caption.setText("Opening document…");caption.setTextSize(16);
        col.addView(caption);col.addView(image,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout bar=new LinearLayout(this);
        Button prev=new Button(this),next=new Button(this),close=new Button(this);
        prev.setText("Previous");next.setText("Next");close.setText("Close");
        for(Button b:new Button[]{prev,next,close})bar.addView(b,new LinearLayout.LayoutParams(0,-2,1));
        prev.setEnabled(false);next.setEnabled(false);close.setOnClickListener(v->d.dismiss());
        col.addView(bar);d.setContentView(col);
        final PdfRenderer[] pdf={null};
        d.setOnDismissListener(dialog->{image.setImageDrawable(null);viewer=null;worker.execute(()->{if(pdf[0]!=null)pdf[0].close();});if(isFinishing()||isDestroyed())worker.shutdown();});
        d.show();
        String cookie=CookieManager.getInstance().getCookie(origin+"/api/patient/file");
        class Pages {
            void show(int index){
                prev.setEnabled(false);next.setEnabled(false);
                worker.execute(()->{
                    try(PdfRenderer.Page p=pdf[0].openPage(index)){
                        float scale=2200f/Math.max(p.getWidth(),p.getHeight());
                        Bitmap page=Bitmap.createBitmap(Math.max(1,Math.round(p.getWidth()*scale)),Math.max(1,Math.round(p.getHeight()*scale)),Bitmap.Config.ARGB_8888);
                        page.eraseColor(Color.WHITE);p.render(page,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                        int count=pdf[0].getPageCount();
                        runOnUiThread(()->{if(viewer!=d)return;image.setImageBitmap(page);caption.setText("Page "+(index+1)+" of "+count);
                            prev.setEnabled(index>0);next.setEnabled(index+1<count);
                            prev.setOnClickListener(v->show(index-1));next.setOnClickListener(v->show(index+1));});
                    }catch(Exception e){runOnUiThread(()->caption.setText("Unable to display this page."));}
                });
            }
        }
        worker.execute(()->{
            HttpsURLConnection c=null;File tmp=null;
            try{
                if(cookie==null)throw new IOException();
                c=(HttpsURLConnection)new URL(u.toString()).openConnection();
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(20000);
                c.setUseCaches(false);c.setRequestProperty("Cookie",cookie);
                if(c.getResponseCode()!=200)throw new IOException();
                String type=c.getContentType().split(";")[0];
                tmp=File.createTempFile("record-", ".tmp",getCacheDir());
                try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(tmp)){
                    byte[] buf=new byte[16384];int len,total=0;
                    while((len=in.read(buf))!=-1){total+=len;if(total>32*1024*1024)throw new IOException();out.write(buf,0,len);}
                }
                if("application/pdf".equals(type)){
                    ParcelFileDescriptor fd=ParcelFileDescriptor.open(tmp,ParcelFileDescriptor.MODE_READ_ONLY);
                    try{pdf[0]=new PdfRenderer(fd);}catch(Exception e){fd.close();throw e;}
                    runOnUiThread(()->{if(viewer==d)new Pages().show(0);});
                }else if(type.matches("image/(png|jpeg|webp)")){
                    BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;
                    BitmapFactory.decodeFile(tmp.getPath(),o);
                    o.inJustDecodeBounds=false;o.inSampleSize=1;
                    while(Math.max(o.outWidth,o.outHeight)/o.inSampleSize>2600)o.inSampleSize*=2;
                    Bitmap photo=BitmapFactory.decodeFile(tmp.getPath(),o);if(photo==null)throw new IOException();
                    runOnUiThread(()->{if(viewer==d){image.setImageBitmap(photo);caption.setText("Original document");}});
                }else throw new IOException();
            }catch(Exception e){runOnUiThread(()->caption.setText("Could not open this document. Check your connection and sign-in."));}
            finally{if(tmp!=null)tmp.delete();if(c!=null)c.disconnect();}
        });
    }
    @Override protected void onPause(){if(web!=null)web.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();}
    @Override protected void onDestroy(){if(viewer!=null)viewer.dismiss();else worker.shutdown();if(web!=null)web.destroy();super.onDestroy();}
}


