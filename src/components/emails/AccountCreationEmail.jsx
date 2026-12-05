import * as React from 'react';
import {
    Body,
    Container,
    Head,
    Html,
    Link,
    Preview,
    Section,
    Text,
    Hr,
} from '@react-email/components';

export const AccountCreationEmail = ({ name, email, password, url, teacherName }) => (
    <Html lang="vi">
        <Head />
        <Preview>Thông tin đăng nhập PresentX của bạn</Preview>
        <Body style={main}>
            <Container style={container}>
                <Text style={h1}>Chào mừng bạn đến với PresentX</Text>
                <Text style={text}>Chào {name || 'bạn'},</Text>
                <Text style={text}>
                    {teacherName
                        ? `${teacherName} đã thêm bạn vào lớp học và tạo tài khoản PresentX cho bạn.`
                        : 'Tài khoản PresentX của bạn đã được tạo.'}
                </Text>
                <Section style={box}>
                    <Text style={paragraph}>
                        <strong>Email:</strong> {email}
                    </Text>
                    <Text style={paragraph}>
                        <strong>Mật khẩu tạm thời:</strong> {password}
                    </Text>
                </Section>
                <Text style={text}>
                    <strong>Lưu ý:</strong> bạn sẽ được yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên.
                </Text>
                <Section style={btnContainer}>
                    <Link style={button} href={`${String(url || '').replace(/\/+$/, '')}/login`}>
                        Đăng nhập PresentX
                    </Link>
                </Section>
                <Hr style={hr} />
                <Text style={footer}>
                    Nếu bạn không yêu cầu tạo tài khoản này, hãy liên hệ quản trị viên.
                </Text>
            </Container>
        </Body>
    </Html>
);

export default AccountCreationEmail;

const main = {
    backgroundColor: '#ffffff',
    fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
};

const container = {
    margin: '0 auto',
    padding: '20px 0 48px',
};

const h1 = {
    fontSize: '24px',
    lineHeight: '1.3',
    fontWeight: '700',
    color: '#484848',
};

const text = {
    fontSize: '16px',
    lineHeight: '1.4',
    color: '#484848',
    margin: '16px 0',
};

const box = {
    padding: '20px 24px',
    backgroundColor: '#f1f5f9',
    borderRadius: '6px',
    margin: '24px 0',
};

const paragraph = {
    fontSize: '16px',
    lineHeight: '1.5',
    color: '#484848',
    margin: '0',
    marginBottom: '8px',
};

const btnContainer = {
    textAlign: 'center',
    margin: '24px 0',
};

const button = {
    backgroundColor: '#2563eb',
    borderRadius: '6px',
    color: '#fff',
    fontSize: '16px',
    textDecoration: 'none',
    textAlign: 'center',
    display: 'block',
    padding: '12px',
    width: '200px',
    margin: '0 auto',
};

const hr = {
    borderColor: '#e6ebf1',
    margin: '20px 0',
};

const footer = {
    fontSize: '13px',
    lineHeight: '1.4',
    color: '#8a8a8a',
    margin: '16px 0',
};
