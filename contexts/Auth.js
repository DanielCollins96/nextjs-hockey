import { loadAmplify, hasStoredSession } from '../lib/amplify';
import { useState, createContext, useContext, useEffect } from 'react';


const AuthContext = createContext();

const { Provider } = AuthContext;

function UseAuth() {
    return useContext(AuthContext);
}

function AuthProvider({children}) {

    const [user, setUser] = useState(null);
    
    useEffect(() => {
        // Visitors who never signed in have no stored session, so Amplify isn't
        // loaded on their page views at all.
        if (!hasStoredSession()) return;
        loadAmplify()
            .then(({ Auth }) => Auth.currentAuthenticatedUser())
            .then(user => setUser(user))
            .catch(() => setUser(null))
      }, [])

    const signUp = async (userInput) => {
        let { email, password } = userInput
        try {
            const { Auth } = await loadAmplify()
            const { user } = await Auth.signUp({
                username: email,
                password
            })
            return user
        } catch (error) {
            return error
        }
    }

    async function signIn(userInput) {
        let { email, password } = userInput
        try {
            const { Auth } = await loadAmplify()
            const user = await Auth.signIn(email, password);
            return user
        } catch (error) {
            return error
        }
    }

    const logout = () => {
        loadAmplify()
            .then(({ Auth }) => Auth.signOut())
            .then((res) => {
                console.log(`logout res: ${res}`);
                setUser(null)
            })
    }



    return (
        <Provider 
            value={{
                user,
                setUser,
                signUp,
                signIn,
                logout
            }}>
            {children}
        </Provider>
    )
}


export {UseAuth, AuthProvider, AuthContext}; 