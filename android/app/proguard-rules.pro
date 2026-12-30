# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# Optional desktop-only backends of SMBJ/MBassador and Commons Compress.
# Veader uses username/password SMB and ZIP/EPUB, without GSS, EL or XZ/Zstd.
-dontwarn org.ietf.jgss.**
-dontwarn javax.el.**
-dontwarn org.tukaani.xz.**
-dontwarn com.github.luben.zstd.ZstdInputStream

# SMBJ discovers message handlers by annotation at runtime.
# MBassador also creates its internal dispatchers via reflective constructors.
# Keeping only the annotated SMBJ methods leaves a release-only NoSuchMethodException.
-keep class net.engio.mbassy.** { *; }
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations
-keepclassmembers class com.hierynomus.** {
    @net.engio.mbassy.listener.Handler <methods>;
}

-keepclassmembers class com.veader.reader.SmoothGradientManager { *; }
-keepclassmembers class com.veader.reader.VeaderRulerManager { *; }
