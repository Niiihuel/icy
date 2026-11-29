use std::{collections::HashMap, time::Duration};

use zbus::{
    blocking::{Connection, Proxy, connection::Builder},
    zvariant::Value,
};

use super::{DesktopNotification, NotificationIcon};

#[derive(Default)]
pub(super) struct Notifier {
    connection: Option<Connection>,
    icon: Option<NotificationIcon>,
}

impl Notifier {
    pub(super) fn with_icon(icon: Option<NotificationIcon>) -> Self {
        Self {
            connection: None,
            icon,
        }
    }

    pub(super) fn show(&mut self, notification: &DesktopNotification) -> zbus::Result<()> {
        if self.connection.is_none() {
            self.connection = Some(
                Builder::session()?
                    .method_timeout(Duration::from_secs(3))
                    .build()?,
            );
        }
        let result = send(
            self.connection.as_ref().unwrap(),
            notification,
            self.icon.as_ref(),
        );
        if result.is_err() {
            self.connection = None;
        }
        result
    }
}

fn build_hints(
    notice: &DesktopNotification,
    icon: Option<&NotificationIcon>,
) -> HashMap<&'static str, Value<'static>> {
    let urgency = if notice.needs_input { 2_u8 } else { 1 };
    let mut hints = HashMap::from([
        ("urgency", Value::from(urgency)),
        ("desktop-entry", Value::from("icy")),
    ]);
    if let Some(icon) = icon
        && let (Ok(width), Ok(height), Ok(stride)) = (
            i32::try_from(icon.width),
            i32::try_from(icon.height),
            i32::try_from(icon.width.saturating_mul(4)),
        )
        && width > 0
        && height > 0
        && icon.rgba.len() == (icon.width as usize).saturating_mul(icon.height as usize) * 4
    {
        // org.freedesktop.Notifications v1.2 `image-data` hint: (iiibiiay)
        let image_data = (width, height, stride, true, 8_i32, 4_i32, icon.rgba.clone());
        hints.insert("image-data", Value::from(image_data));
    }
    hints
}

fn send(
    connection: &Connection,
    notice: &DesktopNotification,
    icon: Option<&NotificationIcon>,
) -> zbus::Result<()> {
    const SERVICE: &str = "org.freedesktop.Notifications";
    let proxy = Proxy::new(
        connection,
        SERVICE,
        "/org/freedesktop/Notifications",
        SERVICE,
    )?;
    let hints = build_hints(notice, icon);
    let app_icon = if hints.contains_key("image-data") {
        "icy"
    } else {
        "utilities-terminal"
    };
    let body = notice
        .body
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    let _: u32 = proxy.call(
        "Notify",
        &(
            "icy",
            0_u32,
            app_icon,
            &notice.title,
            body,
            Vec::<&str>::new(),
            hints,
            -1_i32,
        ),
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hints_include_desktop_entry_and_image_data_when_icon_is_valid() {
        let notice = DesktopNotification {
            title: "Pi finished".into(),
            body: "icy".into(),
            needs_input: false,
        };
        let icon = NotificationIcon {
            width: 2,
            height: 2,
            rgba: vec![255; 16],
            png: Vec::new(),
        };
        let hints = build_hints(&notice, Some(&icon));
        assert_eq!(hints.get("desktop-entry"), Some(&Value::from("icy")));
        assert_eq!(hints.get("urgency"), Some(&Value::from(1_u8)));
        let image_data = hints
            .get("image-data")
            .expect("image-data hint must be present");
        assert_eq!(image_data.value_signature().to_string(), "(iiibiiay)");
    }

    #[test]
    fn hints_omit_image_data_when_rgba_dimensions_mismatch() {
        let notice = DesktopNotification {
            title: "Pi needs your input".into(),
            body: "icy".into(),
            needs_input: true,
        };
        let bad_icon = NotificationIcon {
            width: 2,
            height: 2,
            rgba: vec![255; 8],
            png: Vec::new(),
        };
        let hints = build_hints(&notice, Some(&bad_icon));
        assert_eq!(hints.get("urgency"), Some(&Value::from(2_u8)));
        assert!(!hints.contains_key("image-data"));
    }
}
